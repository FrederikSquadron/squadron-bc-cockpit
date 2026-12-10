/** Numeric version strings such as "28", "28.5" or "28.5.12345.0". */
export const VERSION_PATTERN = /^\d{1,9}(\.\d{1,9}){0,3}$/;

/**
 * Compares two numeric version strings part by part ("28.10" > "28.5").
 * A missing part counts as lower than any number, so "28.5" < "28.5.0".
 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? -1) - (pb[i] ?? -1);
    if (diff !== 0) return diff;
  }
  return 0;
}
