import { describe, expect, it } from "vitest";
import { describeRunParameters, runTitle } from "./run-labels";

describe("bulk app updates", () => {
  const addOn = {
    scope: "addOn",
    addOnId: "8f0c7f8e-1d5a-4c55-9d1e-2b8e4a5b6c7d",
    addOnName: "Document Capture",
    useUpdateWindow: true,
    excludeMicrosoft: false,
  };

  it("titles a bulk run differently from an update of one app", () => {
    expect(runTitle("app_update", addOn)).toBe("App-updates uitvoeren");
    expect(runTitle("app_update", { useUpdateWindow: true })).toBe("App bijwerken");
  });

  it("describes the choices", () => {
    expect(describeRunParameters("app_update", addOn)).toBe(
      "Add-on Document Capture · in het updatevenster",
    );
    expect(
      describeRunParameters("app_update", {
        ...addOn,
        scope: "all",
        addOnId: null,
        addOnName: null,
        useUpdateWindow: false,
        excludeMicrosoft: true,
      }),
    ).toBe("Alle beschikbare AppSource-updates, zonder Microsoft-apps · meteen uitvoeren");
    expect(describeRunParameters("app_update", { useUpdateWindow: false })).toBe(
      "Meteen uitvoeren",
    );
  });
});
