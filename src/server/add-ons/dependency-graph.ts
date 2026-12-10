/**
 * Turns "who depends on this app" (uninstall requirements, per app) around into
 * "what does this app need". Pure, so it can be tested without BC.
 */

export type DependentRef = {
  appId: string;
  name: string;
  publisher: string | null;
  type: string | null;
};

export type AppRef = {
  appId: string;
  name: string;
  publisher: string | null;
  inAddOn: boolean;
  /** A known AppSource app of the environment that isn't in the add-on yet. */
  addable: boolean;
};

export type AddOnAppDependencies = {
  appId: string;
  name: string;
  /** Installed in the chosen environment. */
  installed: boolean;
  /** False when BC couldn't be asked for this app; its "usedBy" is then unknown. */
  checked: boolean;
  /** Apps this app depends on. */
  needs: AppRef[];
  /** Apps that depend on this app. */
  usedBy: AppRef[];
};

export function buildDependencyView(input: {
  addOnApps: { appId: string; name: string }[];
  /** The AppSource apps of the environment that were looked at. */
  installed: { appId: string; name: string; publisher: string }[];
  /** Dependents per app ID of `installed`; missing when the call failed. */
  dependents: Map<string, DependentRef[]>;
}): AddOnAppDependencies[] {
  const inAddOn = new Set(input.addOnApps.map((app) => app.appId));
  const installed = new Map(input.installed.map((app) => [app.appId, app]));

  const ref = (app: { appId: string; name: string; publisher: string | null }): AppRef => ({
    appId: app.appId,
    name: app.name,
    publisher: app.publisher,
    inAddOn: inAddOn.has(app.appId),
    addable: installed.has(app.appId) && !inAddOn.has(app.appId),
  });
  const byName = (a: AppRef, b: AppRef) => a.name.localeCompare(b.name);

  return input.addOnApps.map((app) => {
    const needs = [...input.dependents.entries()]
      .filter(
        ([appId, list]) =>
          appId !== app.appId && list.some((dependent) => dependent.appId === app.appId),
      )
      .map(([appId]) => ref(installed.get(appId)!))
      .sort(byName);
    const usedBy = (input.dependents.get(app.appId) ?? [])
      .filter((dependent) => dependent.appId !== app.appId)
      .map((dependent) => ref(installed.get(dependent.appId) ?? dependent))
      .sort(byName);
    return {
      appId: app.appId,
      name: installed.get(app.appId)?.name ?? app.name,
      installed: installed.has(app.appId),
      checked: input.dependents.has(app.appId),
      needs,
      usedBy,
    };
  });
}
