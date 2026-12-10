"use client";

import { usePathname, useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui";
import { initialSyncState, type SyncState } from "./form-state";

/** Button that fetches environments via a Server Action and shows the outcome per tenant. */
export function SyncButton({
  action,
  label,
  variant = "secondary",
  showTenantNames = false,
  autoStart = false,
}: {
  action: (prev: SyncState) => Promise<SyncState>;
  label: string;
  variant?: "primary" | "secondary";
  showTenantNames?: boolean;
  /** Run once on load (used right after admin consent), then drop the query string. */
  autoStart?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, initialSyncState);
  const router = useRouter();
  const pathname = usePathname();
  const started = useRef(false);

  useEffect(() => {
    // The ref guards against the double effect run of React Strict Mode in development.
    if (!autoStart || started.current) return;
    started.current = true;
    startTransition(() => formAction());
  }, [autoStart, formAction]);

  useEffect(() => {
    // Done: remove ?consent=... so the page shows the fresh state, not the consent banner.
    if (autoStart && state.status === "done") router.replace(pathname, { scroll: false });
  }, [autoStart, state.status, router, pathname]);

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant={variant} disabled={pending}>
          {pending ? "Bezig met ophalen…" : label}
        </Button>
      </form>
      {!pending && state.status === "done" && (
        <ul className="max-w-md text-right text-xs" role="status">
          {state.results.length === 0 && <li className="text-zinc-500">Geen tenants gevonden.</li>}
          {state.results.map((result, index) => (
            <li key={index} className={result.ok ? "text-green-700" : "text-red-700"}>
              {showTenantNames && <span className="font-medium">{result.tenantName}: </span>}
              {result.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
