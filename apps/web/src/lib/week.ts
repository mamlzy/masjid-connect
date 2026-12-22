import { weekOf, type Day, type LocalDate } from "@workspace/schedule";
import { useEffect, useRef, useState } from "react";

export type WeekDay = { date: LocalDate; day: Day };

/**
 * The `date` input that asks for the week containing `date`: its Monday, or undefined for the
 * current week, which is what the server renders.
 */
export function weekParam(date: LocalDate, today: LocalDate): LocalDate | undefined {
  const week = weekOf(date);
  return week.some((weekDay) => weekDay.date === today) ? undefined : week[0]!.date;
}

/**
 * The day to show in `week`: the first of `chosen` that falls in it, else today, else the first
 * day with an Occurrence, else Monday.
 */
export function selectedDay(
  week: WeekDay[],
  {
    today,
    occurrenceDates,
    chosen = [],
  }: { today: LocalDate; occurrenceDates: Iterable<LocalDate>; chosen?: (LocalDate | undefined)[] },
): WeekDay {
  const inWeek = (date: LocalDate | undefined) => week.find((weekDay) => weekDay.date === date);
  const withOccurrence = new Set(occurrenceDates);
  return (
    chosen.map(inWeek).find(Boolean) ??
    inWeek(today) ??
    week.find((weekDay) => withOccurrence.has(weekDay.date)) ??
    week[0]!
  );
}

/** DOM id of a day's tab or heading, which gets the focus when a shortcut opens that day. */
export const dayElementId = (date: LocalDate) => `hari-${date}`;

type OpenWeek = {
  /** `date` input of the open week; undefined = the current week. */
  date?: LocalDate;
  /** Day opened by the "Berikutnya" shortcut. */
  target?: LocalDate;
  /** Page height when the week was opened. */
  minHeight?: number;
};

/**
 * Which week a page shows. Put `pageRef` and `pageStyle` on the page's root element: the page
 * never gets shorter when the week changes, so the browser does not have to move the scroll
 * position.
 */
export function useOpenWeek() {
  const pageRef = useRef<HTMLElement>(null);
  const [{ date, target, minHeight }, setState] = useState<OpenWeek>({});
  return {
    date,
    target,
    pageRef,
    pageStyle: { minHeight },
    openWeek: (next: LocalDate | undefined, nextTarget?: LocalDate) =>
      setState({ date: next, target: nextTarget, minHeight: pageRef.current?.offsetHeight }),
  };
}

/**
 * After a shortcut opened `target`, focuses that day once its week is shown (the button that
 * was tapped is gone by then) and scrolls to it only if it is off screen.
 */
export function useFocusDay(target: LocalDate | undefined, week: WeekDay[]) {
  const shown = target !== undefined && week.some((weekDay) => weekDay.date === target);
  useEffect(() => {
    if (!shown) return;
    const element = document.getElementById(dayElementId(target));
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest" });
  }, [shown, target]);
}
