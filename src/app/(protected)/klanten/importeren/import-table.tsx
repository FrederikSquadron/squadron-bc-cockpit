"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert, Button, Input } from "@/components/ui";
import { initialImportState, type ImportState } from "../form-state";

export type ImportRow = {
  tenantId: string;
  displayName: string;
  linkedTo: { customerId: string; customerName: string } | null;
  suggestedCustomerId: string | null;
};

type Props = {
  rows: ImportRow[];
  customers: { id: string; name: string }[];
  action: (prev: ImportState, formData: FormData) => Promise<ImportState>;
};

export function ImportTable({ rows, customers, action }: Props) {
  const [filter, setFilter] = useState("");
  const [showLinked, setShowLinked] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<Record<string, string>>({});

  const [state, formAction, pending] = useActionState(
    async (prev: ImportState, formData: FormData) => {
      const result = await action(prev, formData);
      if (result.status === "done") setSelected(new Set());
      return result;
    },
    initialImportState,
  );

  const term = filter.trim().toLowerCase();
  const isVisible = (row: ImportRow) =>
    (showLinked || !row.linkedTo) &&
    (!term || row.displayName.toLowerCase().includes(term) || row.tenantId.includes(term));

  const visibleSelectable = rows
    .filter((row) => !row.linkedTo && isVisible(row))
    .map((row) => row.tenantId);
  const allVisibleSelected =
    visibleSelectable.length > 0 && visibleSelectable.every((id) => selected.has(id));
  const linkedCount = rows.filter((row) => row.linkedTo).length;
  const succeeded = state.results.filter((r) => r.ok);
  const failed = state.results.filter((r) => !r.ok);

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAllVisible(on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of visibleSelectable) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  return (
    <form action={formAction} className="space-y-4">
      {state.status === "error" && state.message && <Alert>{state.message}</Alert>}
      {state.status === "done" && (
        <div className="space-y-2">
          {succeeded.length > 0 && (
            <Alert tone="success">
              {succeeded.length} {succeeded.length === 1 ? "tenant" : "tenants"} geïmporteerd.
            </Alert>
          )}
          {failed.length > 0 && (
            <div role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
              <p className="font-medium">{failed.length} niet geïmporteerd:</p>
              <ul className="mt-1 list-disc pl-5">
                {failed.map((r) => (
                  <li key={r.entraTenantId}>
                    {r.tenantName || r.entraTenantId}: {r.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <div className="w-72">
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter op naam of tenant-ID"
            aria-label="Filter op naam of tenant-ID"
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-700">
          <input
            type="checkbox"
            checked={showLinked}
            onChange={(event) => setShowLinked(event.target.checked)}
          />
          Toon ook al gekoppelde tenants ({linkedCount})
        </label>
        <span className="text-sm text-zinc-500">
          {rows.length} GDAP-klanten · {selected.size} geselecteerd
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
            <tr>
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="Alle zichtbare tenants selecteren"
                  checked={allVisibleSelected}
                  disabled={visibleSelectable.length === 0}
                  onChange={(event) => toggleAllVisible(event.target.checked)}
                />
              </th>
              <th className="px-3 py-2 font-medium">GDAP-klant</th>
              <th className="px-3 py-2 font-medium">Importeren als</th>
              <th className="px-3 py-2 font-medium">Klantnaam</th>
              <th className="px-3 py-2 font-medium">Tenantnaam</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((row) => {
              const id = row.tenantId;
              const target = targets[id] ?? row.suggestedCustomerId ?? "new";
              const isSelected = selected.has(id);
              return (
                <tr
                  key={id}
                  hidden={!isVisible(row)}
                  className={
                    row.linkedTo ? "bg-zinc-50 text-zinc-500" : isSelected ? "bg-blue-50/50" : ""
                  }
                >
                  <td className="px-3 py-2 align-top">
                    {!row.linkedTo && (
                      <input
                        type="checkbox"
                        name="select"
                        value={id}
                        checked={isSelected}
                        onChange={(event) => toggle(id, event.target.checked)}
                        aria-label={`${row.displayName} selecteren`}
                      />
                    )}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <div className="font-medium text-zinc-900">{row.displayName}</div>
                    <div className="font-mono text-xs text-zinc-500">{id}</div>
                  </td>
                  {row.linkedTo ? (
                    <td colSpan={3} className="px-3 py-2 align-top">
                      Al gekoppeld aan{" "}
                      <Link
                        href={`/klanten/${row.linkedTo.customerId}`}
                        className="font-medium hover:underline"
                      >
                        {row.linkedTo.customerName}
                      </Link>
                    </td>
                  ) : (
                    <>
                      <td className="px-3 py-2 align-top">
                        <select
                          name={`target:${id}`}
                          value={target}
                          onChange={(event) =>
                            setTargets((t) => ({ ...t, [id]: event.target.value }))
                          }
                          className="w-56 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm"
                          aria-label={`Doel voor ${row.displayName}`}
                        >
                          <option value="new">Nieuwe klant</option>
                          {customers.length > 0 && (
                            <optgroup label="Koppelen aan bestaande klant">
                              {customers.map((customer) => (
                                <option key={customer.id} value={customer.id}>
                                  {customer.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </td>
                      <td className="px-3 py-2 align-top">
                        {target === "new" ? (
                          <Input
                            name={`customerName:${id}`}
                            defaultValue={row.displayName}
                            maxLength={100}
                            aria-label={`Klantnaam voor ${row.displayName}`}
                          />
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <Input
                          name={`tenantName:${id}`}
                          defaultValue={row.displayName}
                          maxLength={100}
                          aria-label={`Tenantnaam voor ${row.displayName}`}
                        />
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Button type="submit" disabled={pending || selected.size === 0}>
        {pending
          ? "Bezig met importeren…"
          : `${selected.size} ${selected.size === 1 ? "tenant" : "tenants"} importeren`}
      </Button>
    </form>
  );
}
