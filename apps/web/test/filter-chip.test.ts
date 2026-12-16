import { describe, expect, it } from "vitest";

import { filterFromChip, dayChoices } from "../src/lib/filter-chip.ts";

describe("filterFromChip: discovery chips to the API filter", () => {
  it("no chips means no filter", () => {
    expect(filterFromChip([])).toEqual({ filter: undefined, today: false });
  });

  it("each chip becomes one condition; time ranges are combined in a fixed order", () => {
    expect(filterFromChip(["evening", "verified", "women", "morning", "live", "today"])).toEqual({
      filter: {
        verifiedOnly: true,
        womenOnly: true,
        hasLivestream: true,
        timings: ["morning", "evening"],
      },
      today: true,
    });
  });

  it("Hari ini alone adds no Lecture condition", () => {
    expect(filterFromChip(["today"])).toEqual({ filter: undefined, today: true });
  });
});

describe("dayChoices: day choices on Home", () => {
  it("seven days from today, the first two named Hari ini and Besok", () => {
    // 2026-12-15 is a Tuesday.
    expect(dayChoices("2026-12-15")).toEqual([
      { date: "2026-12-15", label: "Hari ini" },
      { date: "2026-12-16", label: "Besok" },
      { date: "2026-12-17", label: "Kamis" },
      { date: "2026-12-18", label: "Jumat" },
      { date: "2026-12-19", label: "Sabtu" },
      { date: "2026-12-20", label: "Ahad" },
      { date: "2026-12-21", label: "Senin" },
    ]);
  });
});
