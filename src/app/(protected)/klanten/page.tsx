import Link from "next/link";
import { Suspense } from "react";
import { Input, LinkButton } from "@/components/ui";
import { environmentListHref } from "@/lib/links";
import { requireUser } from "@/server/auth/session";
import { listCustomers } from "@/server/customers/service";

export default function CustomersPage({ searchParams }: PageProps<"/klanten">) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Klanten</h1>
        <div className="flex gap-2">
          <LinkButton href="/klanten/importeren" variant="secondary">
            Importeren uit GDAP
          </LinkButton>
          <LinkButton href="/klanten/nieuw">Nieuwe klant</LinkButton>
        </div>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Klanten laden…</p>}>
        <CustomerList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CustomerList({ searchParams }: Pick<PageProps<"/klanten">, "searchParams">) {
  await requireUser();
  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const customers = await listCustomers(search);

  return (
    <div className="space-y-4">
      <form method="get" className="flex max-w-md gap-2" role="search">
        <Input
          name="q"
          defaultValue={search}
          placeholder="Zoek op naam"
          aria-label="Zoek op naam"
        />
        <button
          type="submit"
          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100"
        >
          Zoeken
        </button>
      </form>

      {customers.length === 0 ? (
        <p className="text-sm text-zinc-600">
          {search
            ? `Geen klanten gevonden voor "${search}".`
            : "Nog geen klanten. Voeg een klant toe of importeer ze uit GDAP."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
              <tr>
                <th className="px-4 py-2 font-medium">Naam</th>
                <th className="px-4 py-2 font-medium">Jira-sleutel</th>
                <th className="px-4 py-2 text-right font-medium">Tenants</th>
                <th className="px-4 py-2 text-right font-medium">Omgevingen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {customers.map((customer) => (
                <tr key={customer.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-2">
                    <Link href={`/klanten/${customer.id}`} className="font-medium hover:underline">
                      {customer.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2 font-mono text-zinc-700">{customer.jiraKey ?? "—"}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{customer.tenantCount}</td>
                  <td className="px-4 py-2 text-right">
                    <div className="flex items-center justify-end gap-2">
                      {customer.failedSyncCount > 0 && (
                        <span
                          className="rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-800"
                          title="De laatste ophaling van minstens één tenant is mislukt"
                        >
                          fout
                        </span>
                      )}
                      {customer.neverSyncedCount > 0 && (
                        <span
                          className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900"
                          title="Minstens één tenant is nog nooit opgehaald"
                        >
                          nooit opgehaald
                        </span>
                      )}
                      {customer.environmentCount > 0 ? (
                        <Link
                          href={environmentListHref({ klant: customer.id })}
                          className="tabular-nums hover:underline"
                        >
                          {customer.environmentCount}
                        </Link>
                      ) : (
                        <span className="text-zinc-400 tabular-nums">0</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
