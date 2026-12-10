/** URL of the environment list, optionally filtered on one customer. */
export function environmentListHref(filters: { klant?: string } = {}): string {
  const params = new URLSearchParams();
  if (filters.klant) params.set("klant", filters.klant);
  const query = params.toString();
  return query ? `/omgevingen?${query}` : "/omgevingen";
}
