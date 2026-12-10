import { isGuid } from "@/server/customers/validation";

/**
 * Filters of the environment list, read from the URL. Parameter names are Dutch because
 * they are part of shareable URLs, e.g. `/omgevingen?klant=<id>&type=Sandbox&versie=28`.
 */
export type EnvironmentFilters = {
  /** Customer ID. */
  klant?: string;
  /** Environment type, e.g. "Production". */
  type?: string;
  /** Version prefix: a major version ("28") or an exact version ("28.5"). */
  versie?: string;
  /** Country code, e.g. "BE". */
  land?: string;
  /** Environment status, e.g. "Active". */
  status?: string;
  /** Free text on customer, tenant or environment name. */
  q?: string;
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** Keeps only valid filter values; anything else is ignored rather than rejected. */
export function parseEnvironmentFilters(params: SearchParams): EnvironmentFilters {
  const filters: EnvironmentFilters = {};
  const klant = first(params.klant).toLowerCase();
  if (isGuid(klant)) filters.klant = klant;
  const type = first(params.type);
  if (/^[A-Za-z]{1,30}$/.test(type)) filters.type = type;
  const versie = first(params.versie);
  if (/^\d{1,4}(\.\d{1,9}){0,3}$/.test(versie)) filters.versie = versie;
  const land = first(params.land).toUpperCase();
  if (/^[A-Z0-9]{2,10}$/.test(land)) filters.land = land;
  const status = first(params.status);
  if (/^[A-Za-z]{1,40}$/.test(status)) filters.status = status;
  const q = first(params.q).slice(0, 100);
  if (q) filters.q = q;
  return filters;
}

export function hasFilters(filters: EnvironmentFilters): boolean {
  return Object.keys(filters).length > 0;
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? -1) - (pb[i] ?? -1);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Options for the version filter: per major version (newest first) an entry "28.x" for
 * the whole major, followed by the exact versions found.
 */
export function versionOptions(versions: string[]): { value: string; label: string }[] {
  const valid = [...new Set(versions)].filter((v) => /^\d+(\.\d+)*$/.test(v));
  const majors = [...new Set(valid.map((v) => v.split(".")[0]))].sort(
    (a, b) => Number(b) - Number(a),
  );
  return majors.flatMap((major) => [
    { value: major, label: `${major}.x (alle)` },
    ...valid
      .filter((v) => v.split(".")[0] === major && v !== major)
      .sort((a, b) => compareVersions(b, a))
      .map((v) => ({ value: v, label: v })),
  ]);
}
