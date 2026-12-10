import { describe, expect, it } from "vitest";
import {
  appStateLabel,
  appStatusDisplay,
  appTypeLabel,
  isUpdateInProgress,
  isUpdatePending,
  lastUpdateFailed,
  isMicrosoftApp,
  ringLabel,
  rolloutStatusLabel,
  safeExternalUrl,
  statusLabel,
  targetTypeLabel,
  updateStatusLabel,
} from "./environment-labels";

describe("environment labels", () => {
  it("reads app states regardless of case", () => {
    expect(appStateLabel("updatePending")).toBe("Update gepland");
    expect(appStateLabel("Installed")).toBe("Geïnstalleerd");
    expect(isUpdatePending("updatePending")).toBe(true);
    expect(isUpdateInProgress("updating")).toBe(true);
    expect(isUpdateInProgress("installed")).toBe(false);
    expect(lastUpdateFailed("failed")).toBe(true);
  });

  it("combines app state and operation status into one status", () => {
    expect(appStatusDisplay("updatePending", "scheduled")).toEqual({
      label: "Update gepland",
      tone: "scheduled",
    });
    expect(appStatusDisplay("updatePending", "Running")).toEqual({
      label: "Wordt bijgewerkt",
      tone: "running",
    });
    expect(appStatusDisplay("installed", "scheduled").label).toBe("Update gepland");
    expect(appStatusDisplay("installed", null)).toEqual({ label: "Geïnstalleerd", tone: "plain" });
  });

  it("labels update and rollout statuses", () => {
    expect(updateStatusLabel("scheduled")).toBe("Gepland");
    expect(updateStatusLabel("Scheduled")).toBe("Gepland");
    expect(updateStatusLabel(null)).toBe("—");
    expect(rolloutStatusLabel("Postponed")).toBe("Uitgesteld");
    expect(rolloutStatusLabel("active")).toBe("Actief");
    expect(rolloutStatusLabel("Other")).toBe("Other");
  });

  it("labels target version kinds regardless of case", () => {
    expect(targetTypeLabel("ga")).toBe("GA");
    expect(targetTypeLabel("GA")).toBe("GA");
    expect(targetTypeLabel("EarlyAccessPreview")).toBe("Early access preview");
    expect(targetTypeLabel(null)).toBe("—");
  });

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
