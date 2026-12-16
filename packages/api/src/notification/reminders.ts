import { pushSubscriptions, users } from "@workspace/db";
import { followedOccurrences, addDays, localDate } from "@workspace/schedule";
import { eq, sql } from "drizzle-orm";

import { myLecturesData } from "../my-lectures/router.ts";
import { speakerName } from "../share/text.ts";
import { enqueue, type NotificationCandidate } from "./queue.ts";
import type { NotificationDeps } from "./send.ts";

/** A Reminder is sent for Occurrences starting within this many minutes. */
export const REMINDER_MINUTES = 60;

/**
 * Queues Reminders for (non-cancelled) Occurrences of followed Places or Speakers that
 * start within the next {@link REMINDER_MINUTES} minutes. Run by the scheduler every
 * minute; a per-Occurrence `key` ensures each Occurrence is reminded only once.
 */
export async function enqueueReminders({ db, clock }: NotificationDeps): Promise<void> {
  const now = clock.now();
  const deadline = now.getTime() + REMINDER_MINUTES * 60_000;
  // A Place's local date can be a day off from WIB (WITA/WIT, past midnight).
  const today = localDate(now, "WIB");
  const range = { from: addDays(today, -1), until: addDays(today, 1) };

  const recipients = await db
    .selectDistinct({ id: pushSubscriptions.userId })
    .from(pushSubscriptions)
    .innerJoin(users, eq(pushSubscriptions.userId, users.id))
    .where(sql`NOT ('reminder' = ANY(${users.mutedNotificationKinds}))`);

  for (const { id: userId } of recipients) {
    const data = await myLecturesData(db, userId, range);
    const candidates: NotificationCandidate[] = followedOccurrences(data, range)
      .filter(
        ({ occurrence }) =>
          !occurrence.cancelled &&
          occurrence.start.getTime() > now.getTime() &&
          occurrence.start.getTime() <= deadline,
      )
      .map(({ lecture, place, occurrence }) => {
        const minutes = Math.round((occurrence.start.getTime() - now.getTime()) / 60_000);
        const time = `${occurrence.estimate ? "~" : ""}${occurrence.startTime} ${place.timeZone}`;
        const speakers = occurrence.speakers
          .map((speaker) => speakerName({ honorific: speaker.honorific, name: speaker.name }))
          .join(", ");
        return {
          userId,
          kind: "reminder",
          key: `reminder:${lecture.id}:${occurrence.date}`,
          title: `${minutes >= 55 ? "1 jam" : `${minutes} menit`} lagi: ${lecture.title}`,
          content: `${time} di ${place.name}${speakers ? ` · ${speakers}` : ""}`,
          url: `/kajian/${lecture.id}`,
          expiresAt: occurrence.start,
        };
      });
    await enqueue(db, candidates);
  }
}
