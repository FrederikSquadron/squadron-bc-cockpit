"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { MAX_BULK_ENVIRONMENTS } from "@/server/runs/bulk-schedule";
import { BulkAppUpdateDialog } from "./bulk-app-update-dialog";
import { BulkScheduleDialog } from "./bulk-schedule-dialog";

export type SelectableRow = { id: string; type: string; customerId: string };

type SelectionContextValue = {
  rows: SelectableRow[];
  selected: Set<string>;
  toggle: (id: string, checked: boolean) => void;
  setAll: (checked: boolean) => void;
};

const SelectionContext = createContext<SelectionContextValue | null>(null);

function useSelection(): SelectionContextValue {
  const value = useContext(SelectionContext);
  if (!value) throw new Error("Selection components must be inside <SelectionProvider>");
  return value;
}

/**
 * Holds the selected environments of the list. Remount it (with a key) when the filters
 * change, so the selection starts empty for a new result.
 */
export function SelectionProvider({
  rows,
  children,
}: {
  rows: SelectableRow[];
  children: ReactNode;
}) {
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  // Only rows still in the list count (e.g. after a refresh removed one).
  const selected = useMemo(
    () => new Set(rows.map((row) => row.id).filter((id) => chosen.has(id))),
    [rows, chosen],
  );
  const value = useMemo<SelectionContextValue>(
    () => ({
      rows,
      selected,
      toggle: (id, checked) =>
        setChosen((previous) => {
          const next = new Set(previous);
          if (checked) next.add(id);
          else next.delete(id);
          return next;
        }),
      setAll: (checked) => setChosen(checked ? new Set(rows.map((row) => row.id)) : new Set()),
    }),
    [rows, selected],
  );
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

/** Header checkbox: selects every row of the current (filtered) list. */
export function SelectAllCheckbox() {
  const { rows, selected, setAll } = useSelection();
  const all = rows.length > 0 && selected.size === rows.length;
  const some = selected.size > 0 && !all;
  return (
    <input
      type="checkbox"
      aria-label="Alle omgevingen in de lijst selecteren"
      checked={all}
      ref={(element) => {
        if (element) element.indeterminate = some;
      }}
      onChange={(event) => setAll(event.target.checked)}
    />
  );
}

export function RowCheckbox({ id, label }: { id: string; label: string }) {
  const { selected, toggle } = useSelection();
  return (
    <input
      type="checkbox"
      aria-label={`${label} selecteren`}
      checked={selected.has(id)}
      onChange={(event) => toggle(id, event.target.checked)}
    />
  );
}

/** Shown when environments are selected: counts and the bulk actions. */
export function SelectionBar({ addOnId }: { addOnId: string | null }) {
  const { rows, selected, setAll } = useSelection();
  const [open, setOpen] = useState<"schedule" | "apps" | null>(null);
  if (selected.size === 0) return null;

  const chosen = rows.filter((row) => selected.has(row.id));
  const production = chosen.filter((row) => row.type === "Production").length;
  const customers = new Set(chosen.map((row) => row.customerId)).size;
  const tooMany = chosen.length > MAX_BULK_ENVIRONMENTS;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-zinc-200 bg-zinc-50 px-4 py-2 text-sm">
      <span>
        <strong>{chosen.length}</strong> {chosen.length === 1 ? "omgeving" : "omgevingen"}{" "}
        geselecteerd bij {customers === 1 ? "1 klant" : `${customers} klanten`}
        {production > 0 && <span className="text-zinc-600"> ({production} productie)</span>}
      </span>
      <Button type="button" disabled={tooMany} onClick={() => setOpen("schedule")}>
        BC-update plannen
      </Button>
      <Button type="button" disabled={tooMany} onClick={() => setOpen("apps")}>
        App-updates uitvoeren
      </Button>
      <button
        type="button"
        className="text-zinc-600 hover:text-zinc-900 hover:underline"
        onClick={() => setAll(false)}
      >
        Selectie wissen
      </button>
      {tooMany && (
        <span className="w-full text-amber-800">
          Selecteer hoogstens {MAX_BULK_ENVIRONMENTS} omgevingen per keer.
        </span>
      )}
      {open === "schedule" && (
        <BulkScheduleDialog
          environmentIds={chosen.map((row) => row.id)}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "apps" && (
        <BulkAppUpdateDialog
          environmentIds={chosen.map((row) => row.id)}
          initialAddOnId={addOnId}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
