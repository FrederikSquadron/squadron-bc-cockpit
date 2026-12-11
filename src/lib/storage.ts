/** From this share of the storage quota on, the cockpit warns (orange). */
export const STORAGE_WARNING_RATIO = 0.7;
/** From this share of the storage quota on, the warning is critical (red). */
export const STORAGE_CRITICAL_RATIO = 0.85;

const KB_PER_MB = 1024;
const KB_PER_GB = 1024 * 1024;

const twoDecimals = new Intl.NumberFormat("nl-BE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const noDecimals = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 0 });

/** "12,40 GB" (like the Admin Center), "850 MB" or "0 MB"; null (unknown) is "—". */
export function formatStorage(kb: number | null): string {
  if (kb === null) return "—";
  if (kb >= KB_PER_GB) return `${twoDecimals.format(kb / KB_PER_GB)} GB`;
  return `${noDecimals.format(kb / KB_PER_MB)} MB`;
}

/** ok below 70%, warning from 70%, critical from 85%, over above the quota. */
export type StorageLevel = "ok" | "warning" | "critical" | "over";

export type StorageUsage = {
  /** Rounded down, so 69.9% doesn't show as 70% without a warning. */
  percent: number;
  level: StorageLevel;
};

/** Usage against the quota; null when the quota is unknown. */
export function storageUsage(usedKb: number, quotaKb: number | null): StorageUsage | null {
  if (quotaKb === null || quotaKb <= 0) return null;
  const ratio = usedKb / quotaKb;
  return {
    percent: Math.floor(ratio * 100),
    level:
      ratio > 1
        ? "over"
        : ratio >= STORAGE_CRITICAL_RATIO
          ? "critical"
          : ratio >= STORAGE_WARNING_RATIO
            ? "warning"
            : "ok",
  };
}

/** "2 van 3", or only the count when the limit is unknown. */
export function countAgainstLimit(count: number, limit: number | null): string {
  return limit === null ? String(count) : `${count} van ${limit}`;
}

/**
 * The Table Information page (8700) in the environment, which shows the size per table.
 * URL format: https://businesscentral.dynamics.com/{tenant}/{environment}?page={id}.
 */
export function tableInformationUrl(entraTenantId: string, environmentName: string): string {
  return `https://businesscentral.dynamics.com/${entraTenantId}/${encodeURIComponent(environmentName)}?page=8700`;
}
