/**
 * Only allow same-origin relative paths as post-login destination, to prevent
 * open redirects (e.g. `//evil.example` or `https://evil.example`).
 */
export function sanitizeReturnTo(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\r\n\t]/.test(value)) return "/";
  if (value.startsWith("/api/auth") || value.startsWith("/login")) return "/";
  return value;
}
