import Link from "next/link";
import { Suspense } from "react";
import { LinkButton } from "@/components/ui";
import { environmentListHref } from "@/lib/links";
import { listAddOns } from "@/server/add-ons/service";
import { requireUser } from "@/server/auth/session";

export default function AddOnsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Add-ons</h1>
          <p className="text-sm text-zinc-600">
            Een add-on is een groep AppSource-apps die samen horen, bv. Continia Document Capture.
          </p>
        </div>
        <LinkButton href="/add-ons/nieuw">Nieuwe add-on</LinkButton>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Add-ons laden…</p>}>
        <AddOnList />
      </Suspense>
    </div>
  );
}

async function AddOnList() {
  await requireUser();
  const addOns = await listAddOns();

  if (addOns.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        Nog geen add-ons. Maak er een aan en kies de apps uit wat de omgevingen al bevatten.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
          <tr>
            <th className="px-4 py-2 font-medium">Naam</th>
            <th className="px-4 py-2 font-medium">Omschrijving</th>
            <th className="px-4 py-2 text-right font-medium">Apps</th>
            <th className="px-4 py-2 text-right font-medium">Omgevingen</th>
            <th className="px-4 py-2 text-right font-medium">Met update</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {addOns.map((addOn) => (
            <tr key={addOn.id} className="hover:bg-zinc-50">
              <td className="px-4 py-2">
                <Link href={`/add-ons/${addOn.id}`} className="font-medium hover:underline">
                  {addOn.name}
                </Link>
              </td>
              <td className="px-4 py-2 text-zinc-600">{addOn.description ?? "—"}</td>
              <td className="px-4 py-2 text-right tabular-nums">{addOn.appCount}</td>
              <td className="px-4 py-2 text-right tabular-nums">
                {addOn.environmentCount > 0 ? (
                  <Link href={environmentListHref({ addon: addOn.id })} className="hover:underline">
                    {addOn.environmentCount}
                  </Link>
                ) : (
                  0
                )}
              </td>
              <td className="px-4 py-2 text-right tabular-nums">
                {addOn.withUpdateCount > 0 ? (
                  <Link
                    href={environmentListHref({ addon: addOn.id, addonUpdate: "ja" })}
                    className="font-medium text-sky-700 hover:underline"
                  >
                    {addOn.withUpdateCount}
                  </Link>
                ) : (
                  <span className="text-zinc-400">0</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
