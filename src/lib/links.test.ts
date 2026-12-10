import { describe, expect, it } from "vitest";
import { environmentListHref } from "./links";

describe("environmentListHref", () => {
  it("links to the full list without filters", () => {
    expect(environmentListHref()).toBe("/omgevingen");
  });

  it("adds the customer filter", () => {
    expect(environmentListHref({ klant: "4803ec07-bbd7-4cc0-905a-b44e9b7daae2" })).toBe(
      "/omgevingen?klant=4803ec07-bbd7-4cc0-905a-b44e9b7daae2",
    );
  });

  it("adds the add-on filters, the update filter only with an add-on", () => {
    expect(environmentListHref({ addon: "a1", addonUpdate: "ja" })).toBe(
      "/omgevingen?addon=a1&addonUpdate=ja",
    );
    expect(environmentListHref({ addonUpdate: "ja" })).toBe("/omgevingen");
  });
});
