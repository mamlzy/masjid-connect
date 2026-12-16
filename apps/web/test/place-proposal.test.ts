import { describe, expect, it } from "vitest";

import { INITIAL_PLACE_FIELDS, fillFromSuggestion } from "../src/lib/place-proposal.ts";

const suggestion = { name: "Masjid Baiturrahim", kind: "mosque" } as const;

describe("fillFromSuggestion: suggested name + kind from a search result in the Place proposal form", () => {
  it("name and kind still empty: both are filled from the suggestion", () => {
    expect(fillFromSuggestion(INITIAL_PLACE_FIELDS, suggestion)).toEqual({
      kind: "mosque",
      name: "Masjid Baiturrahim",
      landmark: "",
    });
  });

  it("a typed name is not overwritten, and an empty kind is not filled either", () => {
    const fields = { kind: null, name: "Masjid Al-Ikhlas RW 05", landmark: "dekat pasar" };
    expect(fillFromSuggestion(fields, suggestion)).toEqual(fields);
  });

  it("empty name but kind already picked: the name is filled, the User's kind stays", () => {
    const fields = { kind: "building", name: "  ", landmark: "" } as const;
    expect(fillFromSuggestion(fields, suggestion)).toEqual({
      kind: "building",
      name: "Masjid Baiturrahim",
      landmark: "",
    });
  });

  it("no suggestion (street, minimarket, area): the fields don't change", () => {
    expect(fillFromSuggestion(INITIAL_PLACE_FIELDS, null)).toEqual(INITIAL_PLACE_FIELDS);
  });

  describe("picking another mosque after the name was filled from a suggestion", () => {
    const otherSuggestion = { name: "Musholla Al-Furqon", kind: "musalla" } as const;
    const fromSuggestion = fillFromSuggestion(INITIAL_PLACE_FIELDS, suggestion);

    it("name and kind from the previous suggestion are replaced by the new one", () => {
      expect(
        fillFromSuggestion(
          { ...fromSuggestion, landmark: "dekat pasar" },
          otherSuggestion,
          suggestion,
        ),
      ).toEqual({
        kind: "musalla",
        name: "Musholla Al-Furqon",
        landmark: "dekat pasar",
      });
    });

    it("a name the User changed after it was filled is not overwritten", () => {
      const fields = { ...fromSuggestion, name: "Masjid Baiturrahim Beji" };
      expect(fillFromSuggestion(fields, otherSuggestion, suggestion)).toEqual(fields);
    });

    it("the kind the User picked stays, the suggested name is still replaced", () => {
      const fields = { ...fromSuggestion, kind: "building" } as const;
      expect(fillFromSuggestion(fields, otherSuggestion, suggestion)).toEqual({
        kind: "building",
        name: "Musholla Al-Furqon",
        landmark: "",
      });
    });

    it("picking a result without a suggestion (street, area) doesn't clear the name", () => {
      expect(fillFromSuggestion(fromSuggestion, null, suggestion)).toEqual(fromSuggestion);
    });
  });
});
