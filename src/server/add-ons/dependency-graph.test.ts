import { describe, expect, it } from "vitest";
import { buildDependencyView, type DependentRef } from "./dependency-graph";

const core = { appId: "core", name: "Continia Core", publisher: "Continia Software" };
const dc = { appId: "dc", name: "Continia Document Capture", publisher: "Continia Software" };
const doc = { appId: "do", name: "Continia Document Output", publisher: "Continia Software" };
const online = { appId: "oc", name: "Continia Online Connector", publisher: "Continia Software" };
const pte = { appId: "pte", name: "Klant-extensie", publisher: "Squadron", type: "PTE" };

const dependent = (app: { appId: string; name: string; publisher: string }, type = "Global") =>
  ({ ...app, type }) satisfies DependentRef;

describe("buildDependencyView", () => {
  const dependents = new Map<string, DependentRef[]>([
    ["core", [dependent(dc), dependent(doc), dependent(online)]],
    ["oc", [dependent(dc)]],
    ["dc", [pte]],
    ["do", []],
  ]);

  it("turns dependents around into what an app needs", () => {
    const [view] = buildDependencyView({
      addOnApps: [{ appId: "dc", name: "Document Capture" }],
      installed: [core, dc, doc, online],
      dependents,
    });
    expect(view.needs.map((app) => app.name)).toEqual([
      "Continia Core",
      "Continia Online Connector",
    ]);
    expect(view.needs.every((app) => app.addable && !app.inAddOn)).toBe(true);
    expect(view).toMatchObject({
      name: "Continia Document Capture",
      installed: true,
      checked: true,
    });
  });

  it("lists who uses an app; a PTE can't be added", () => {
    const [dcView] = buildDependencyView({
      addOnApps: [{ appId: "dc", name: "DC" }],
      installed: [core, dc, doc, online],
      dependents,
    });
    expect(dcView.usedBy).toEqual([
      {
        appId: "pte",
        name: "Klant-extensie",
        publisher: "Squadron",
        inAddOn: false,
        addable: false,
      },
    ]);
  });

  it("marks apps already in the add-on", () => {
    const views = buildDependencyView({
      addOnApps: [
        { appId: "core", name: "Core" },
        { appId: "do", name: "DO" },
      ],
      installed: [core, dc, doc, online],
      dependents,
    });
    const coreView = views.find((view) => view.appId === "core")!;
    expect(coreView.needs).toEqual([]);
    expect(coreView.usedBy.find((app) => app.appId === "do")).toMatchObject({
      inAddOn: true,
      addable: false,
    });
  });

  it("reports apps that aren't installed or couldn't be checked", () => {
    const [view] = buildDependencyView({
      addOnApps: [{ appId: "missing", name: "Weg" }],
      installed: [core],
      dependents: new Map(),
    });
    expect(view).toMatchObject({ name: "Weg", installed: false, checked: false, needs: [] });
  });
});
