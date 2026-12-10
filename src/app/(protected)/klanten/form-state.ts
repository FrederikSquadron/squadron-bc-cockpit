/** State returned by Server Actions to the forms that use `useActionState`. */
export type FormState = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Submitted values, so fields keep their input after a validation error. */
  values?: Record<string, string>;
};

export const initialFormState: FormState = { status: "idle" };

/** State of the GDAP import form. */
export type ImportState = {
  status: "idle" | "done" | "error";
  message?: string;
  results: { entraTenantId: string; tenantName: string; ok: boolean; message: string }[];
};

export const initialImportState: ImportState = { status: "idle", results: [] };

/** State of the "fetch environments" buttons. */
export type SyncState = {
  status: "idle" | "done";
  results: { tenantName: string; ok: boolean; message: string }[];
};

export const initialSyncState: SyncState = { status: "idle", results: [] };
