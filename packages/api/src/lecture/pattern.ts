import { isDeepStrictEqual } from "node:util";

import type { Pattern } from "@workspace/schedule";

/** Whether two patterns mean the same schedule: the order of days or weeks does not matter. */
export function samePattern(a: Pattern, b: Pattern): boolean {
  return isDeepStrictEqual(sorted(a), sorted(b));
}

function sorted(pattern: Pattern): Pattern {
  if (pattern.kind === "weekly") return { ...pattern, days: pattern.days.toSorted() };
  if (pattern.kind === "one_off") return pattern;
  return { ...pattern, weeksOfMonth: pattern.weeksOfMonth.toSorted() };
}
