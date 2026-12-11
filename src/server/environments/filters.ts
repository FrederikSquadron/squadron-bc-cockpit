import { compareVersions, VERSION_PATTERN } from "@/lib/versions";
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
  /** Next BC update scheduled on or after this date ("YYYY-MM-DD", Belgian time). */
  updateVan?: string;
  /** Next BC update scheduled on or before this date ("YYYY-MM-DD", Belgian time). */
  updateTot?: string;
  /** AppSource updates available: "ja" or "nee". */
  appUpdates?: "ja" | "nee";
  /** Installed app whose name or publisher contains this text, e.g. "Continia". */
  app?: string;
  /** Environment version lower than this version, e.g. "28.5". */
  versieLager?: string;
  /** Add-on ID: at least one app of the add-on is installed. */
  addon?: string;
  /** With `addon`: an app of the add-on has an update ("ja") or none has ("nee"). */
  addonUpdate?: "ja" | "nee";
  /**
   * The tenant uses at least the warning share (70%, "hoog") or the critical share
   * (85%, "kritiek") of its storage quota.
   */
  opslag?: "hoog" | "kritiek";
};

/** Filters that only match environments whose details (apps, updates) were fetched. */
export const DETAILS_FILTER_KEYS = [
  "updateVan",
  "updateTot",
  "appUpdates",
  "app",
  "addon",
  "addonUpdate",
] as const;

export function hasDetailsFilters(filters: EnvironmentFilters): boolean {
  return DETAILS_FILTER_KEYS.some((key) => filters[key] !== undefined);
}

/** The filters without the ones that depend on fetched details. */
export function withoutDetailsFilters(filters: EnvironmentFilters): EnvironmentFilters {
  const rest = { ...filters };
  for (const key of DETAILS_FILTER_KEYS) delete rest[key];
  return rest;
}

/** A real calendar date in "YYYY-MM-DD" format. */
function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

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
  const updateVan = first(params.updateVan);
  if (isIsoDate(updateVan)) filters.updateVan = updateVan;
  const updateTot = first(params.updateTot);
  if (isIsoDate(updateTot)) filters.updateTot = updateTot;
  const appUpdates = first(params.appUpdates);
  if (appUpdates === "ja" || appUpdates === "nee") filters.appUpdates = appUpdates;
  const app = first(params.app).slice(0, 100);
  if (app) filters.app = app;
  const versieLager = first(params.versieLager);
  if (VERSION_PATTERN.test(versieLager)) filters.versieLager = versieLager;
  const opslag = first(params.opslag);
  if (opslag === "hoog" || opslag === "kritiek") filters.opslag = opslag;
  const addon = first(params.addon).toLowerCase();
  if (isGuid(addon)) {
    filters.addon = addon;
    // Only meaningful for a chosen add-on.
    const addonUpdate = first(params.addonUpdate);
    if (addonUpdate === "ja" || addonUpdate === "nee") filters.addonUpdate = addonUpdate;
  }
  return filters;
}

export function hasFilters(filters: EnvironmentFilters): boolean {
  return Object.keys(filters).length > 0;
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
