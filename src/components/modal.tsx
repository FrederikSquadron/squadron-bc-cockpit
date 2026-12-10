"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A simple modal dialog. Escape and the backdrop close it, unless `busy` (an action is
 * running and must not be abandoned halfway).
 */
export function Modal({
  title,
  onClose,
  busy = false,
  children,
  footer,
  size = "md",
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  /** "lg" for dialogs with a wide table, e.g. a bulk preview. */
  size?: "md" | "lg";
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-zinc-900/40 p-4 sm:p-10"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${size === "lg" ? "max-w-4xl" : "max-w-2xl"} rounded-lg bg-white shadow-xl focus:outline-none`}
      >
        <div className="border-b border-zinc-200 px-6 py-4">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
        </div>
        <div className="max-h-[65vh] space-y-4 overflow-y-auto px-6 py-4 text-sm">{children}</div>
        {footer && (
          <div className="flex flex-wrap justify-end gap-3 border-t border-zinc-200 px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The extra confirmation for production environments. Without `count` it confirms the one
 * environment of the action; with `count` (bulk) it names the number of production ones.
 */
export function ProductionConfirm({
  checked,
  onChange,
  disabled,
  count,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  count?: number;
}) {
  return (
    <label className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-amber-900">
      <input
        type="checkbox"
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        {count === undefined ? (
          <>
            Ik bevestig dat dit een <strong>productieomgeving</strong> is.
          </>
        ) : count === 1 ? (
          <>
            Ik bevestig de <strong>productieomgeving</strong>.
          </>
        ) : (
          <>
            Ik bevestig de <strong>{count} productieomgevingen</strong>.
          </>
        )}
      </span>
    </label>
  );
}
