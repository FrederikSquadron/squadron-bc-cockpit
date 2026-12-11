import { describe, expect, it } from "vitest";
import { summarizeStatusRefresh } from "./run-status";

const result = (values: Partial<Parameters<typeof summarizeStatusRefresh>[0][number]>) => ({
  environmentId: "e",
  label: "Klant / env",
  checked: 0,
  finished: 0,
  succeeded: 0,
  failed: 0,
  error: null,
  ...values,
});

describe("summarizeStatusRefresh", () => {
  it("adds up the environments", () => {
    expect(
      summarizeStatusRefresh([
        result({ checked: 3, finished: 3, succeeded: 3 }),
        result({ checked: 3, finished: 2, succeeded: 1, failed: 1 }),
      ]),
    ).toBe("6 gecontroleerd, 5 afgerond (4 gelukt, 1 mislukt).");
  });

  it("mentions cancelled updates and environments that could not be checked", () => {
    expect(
      summarizeStatusRefresh([
        result({ checked: 2, finished: 1 }),
        result({ error: "Geen toegang." }),
      ]),
    ).toBe(
      "2 gecontroleerd, 1 afgerond (1 geannuleerd). 1 omgeving kon niet gecontroleerd worden.",
    );
  });

  it("says when nothing was checked", () => {
    expect(summarizeStatusRefresh([])).toBe("Geen status opgehaald.");
    expect(summarizeStatusRefresh([result({ checked: 2 })])).toBe("2 gecontroleerd, 0 afgerond.");
  });
});
