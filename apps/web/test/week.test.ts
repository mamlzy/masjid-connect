import { weekOf } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { selectedDay, weekParam } from "../src/lib/week";

const TODAY = "2026-12-15"; // Tuesday

describe("weekParam", () => {
  it.each([
    { date: "2026-12-14", param: undefined },
    { date: "2026-12-20", param: undefined },
    { date: "2026-12-21", param: "2026-12-21" },
    { date: "2027-01-09", param: "2027-01-04" },
    { date: "2026-12-13", param: "2026-12-07" },
  ])("$date -> $param", ({ date, param }) => {
    expect(weekParam(date, TODAY)).toBe(param);
  });
});

describe("selectedDay", () => {
  const thisWeek = weekOf(TODAY);
  const otherWeek = weekOf("2027-01-09");

  it("is today in the current week, even when another day has the first Occurrence", () => {
    const day = selectedDay(thisWeek, { today: TODAY, occurrenceDates: ["2026-12-14"] });
    expect(day).toEqual({ date: "2026-12-15", day: "tuesday" });
  });

  it("is the first day with an Occurrence in another week", () => {
    const occurrenceDates = ["2027-01-09", "2027-01-07"];
    expect(selectedDay(otherWeek, { today: TODAY, occurrenceDates }).day).toBe("thursday");
  });

  it("is Monday in another week without Occurrences", () => {
    expect(selectedDay(otherWeek, { today: TODAY, occurrenceDates: [] }).day).toBe("monday");
  });

  it("is the chosen day, as long as it is in the shown week", () => {
    const base = { today: TODAY, occurrenceDates: ["2027-01-07"] };
    expect(selectedDay(otherWeek, { ...base, chosen: ["2027-01-09"] }).day).toBe("saturday");
    expect(selectedDay(otherWeek, { ...base, chosen: ["2026-12-16"] }).day).toBe("thursday");
    const chosen = [undefined, "2026-12-16", "2027-01-08"];
    expect(selectedDay(otherWeek, { ...base, chosen }).day).toBe("friday");
  });
});
