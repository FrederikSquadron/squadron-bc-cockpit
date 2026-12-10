/** URL of the environment list, optionally filtered on a customer or an add-on. */
export function environmentListHref(
  filters: { klant?: string; addon?: string; addonUpdate?: "ja" | "nee" } = {},
): string {
  const params = new URLSearchParams();
  if (filters.klant) params.set("klant", filters.klant);
  if (filters.addon) {
    params.set("addon", filters.addon);
    if (filters.addonUpdate) params.set("addonUpdate", filters.addonUpdate);
  }
  const query = params.toString();
  return query ? `/omgevingen?${query}` : "/omgevingen";
}
