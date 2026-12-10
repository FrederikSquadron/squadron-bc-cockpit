import { describe, expect, it } from "vitest";
import {
  appTypeLabel,
  isMicrosoftApp,
  ringLabel,
  safeExternalUrl,
  statusLabel,
} from "./environment-labels";

describe("environment labels", () => {
  it("labels release rings", () => {
    expect(ringLabel("Production")).toBe("Productie (algemene releases)");
    expect(ringLabel("Fast")).toBe("Fast");
    expect(ringLabel(null)).toBe("—");
  });

  it("translates known values and keeps unknown ones", () => {
    expect(statusLabel("Active")).toBe("Actief");
    expect(statusLabel("SomethingNew")).toBe("SomethingNew");
    expect(appTypeLabel("tenant")).toBe("PTE");
    expect(appTypeLabel(null)).toBe("—");
  });

  it("recognizes Microsoft apps by publisher", () => {
    expect(isMicrosoftApp("Microsoft")).toBe(true);
    expect(isMicrosoftApp(" microsoft ")).toBe(true);
    expect(isMicrosoftApp("Continia Software")).toBe(false);
  });

  it("only links to https URLs", () => {
    expect(safeExternalUrl("https://businesscentral.dynamics.com/x")).toBe(
      "https://businesscentral.dynamics.com/x",
    );
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});
