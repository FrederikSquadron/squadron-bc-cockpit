/** An app to update, with the IDs of apps its update requires (from "availableUpdates"). */
export type OrderableApp = { appId: string; requires: string[] };

/**
 * Orders app updates so that an app comes after the apps it requires, when those are
 * also in the list. Keeps the given order otherwise; a dependency cycle falls back to it.
 */
export function orderByDependencies<T extends OrderableApp>(apps: T[]): T[] {
  const byId = new Map(apps.map((app) => [app.appId.toLowerCase(), app]));
  const ordered: T[] = [];
  const done = new Set<string>();
  const visiting = new Set<string>();

  const visit = (app: T) => {
    const id = app.appId.toLowerCase();
    if (done.has(id) || visiting.has(id)) return; // visiting: cycle, keep current position
    visiting.add(id);
    for (const required of app.requires) {
      const dependency = byId.get(required.toLowerCase());
      if (dependency) visit(dependency);
    }
    visiting.delete(id);
    done.add(id);
    ordered.push(app);
  };
  apps.forEach(visit);
  return ordered;
}

/** App IDs in the "requirements" of an available update (unknown shapes are ignored). */
export function requiredAppIds(requirements: unknown): string[] {
  if (!Array.isArray(requirements)) return [];
  return requirements
    .map((requirement) =>
      requirement !== null && typeof requirement === "object" && "appId" in requirement
        ? (requirement as { appId: unknown }).appId
        : null,
    )
    .filter((id): id is string => typeof id === "string" && id !== "");
}
