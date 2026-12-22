import { isDeepStrictEqual } from "node:util";

import { lectures, lectureSpeakers, places, speakers, type Tx } from "@workspace/db";
import { and, asc, eq } from "drizzle-orm";

import { samePattern } from "../lecture/pattern.ts";
import { scheduleText, speakerName } from "../share/text.ts";
import { VISIBLE_LECTURE_AND_PLACE, VISIBLE_SPEAKER } from "../visibility.ts";
import { followersOf } from "./followers.ts";
import { enqueue } from "./queue.ts";

export type LectureSchedule = NonNullable<Awaited<ReturnType<typeof readSchedule>>>;

/**
 * A Lecture's schedule and regular Speakers as they are now, or null if it is not publicly
 * visible. Read it before a change (with the Lecture locked), then pass it to an announcement.
 */
export async function readSchedule(tx: Tx, lectureId: string) {
  const [lecture] = await tx
    .select({
      id: lectures.id,
      title: lectures.title,
      pattern: lectures.pattern,
      timing: lectures.timing,
      place: { id: places.id, name: places.name, zone: places.timeZone },
    })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(eq(lectures.id, lectureId), VISIBLE_LECTURE_AND_PLACE));
  if (!lecture) return null;
  const list = await tx
    .select({ id: speakers.id, honorific: speakers.honorific, name: speakers.name })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .where(and(eq(lectureSpeakers.lectureId, lectureId), VISIBLE_SPEAKER))
    .orderBy(asc(lectureSpeakers.position));
  return { ...lecture, speakers: list };
}

/**
 * Queues the "Jadwal berubah" notification once an Edit Proposal is applied, for followers of
 * the Place and of the old and new regular Speakers, but not for its proposer. Compares the data
 * itself, so an edit of other fields, or one that was already in effect, is not announced.
 */
export async function announceScheduleChange(
  tx: Tx,
  before: LectureSchedule,
  editProposal: { id: string; proposerId: string | null },
): Promise<void> {
  const after = await readSchedule(tx, before.id);
  if (!after) return;

  const changes: string[] = [];
  if (
    !samePattern(after.pattern, before.pattern) ||
    !isDeepStrictEqual(after.timing, before.timing)
  ) {
    changes.push(`Kini ${schedule(after)}, sebelumnya ${schedule(before)}`);
  }
  // The order of the Speakers does not matter to followers.
  if (!isDeepStrictEqual(speakerIds(after).toSorted(), speakerIds(before).toSorted())) {
    const names = speakerNames(after);
    changes.push(
      `${names ? `Pemateri kini ${names}` : "Tanpa Pemateri"}, sebelumnya ${speakerNames(before) || "tanpa Pemateri"}`,
    );
  }
  if (!changes.length) return;

  await announce(tx, {
    lectures: [before, after],
    except: editProposal.proposerId,
    key: `schedule_change:${editProposal.id}`,
    title: `Jadwal berubah: ${after.title}`,
    content: `${changes.join(". ")} · ${after.place.name}`,
    url: `/kajian/${after.id}`,
  });
}

/**
 * Queues the "Kajian berhenti" notification for followers of the Place and of the regular
 * Speakers, but not for `except` (whoever proposed it, or the Admin who did it directly). Opens
 * the Place page, because a Discontinued Lecture has no page.
 */
export async function announceDiscontinued(
  tx: Tx,
  before: LectureSchedule,
  except: string | null,
): Promise<void> {
  await announce(tx, {
    lectures: [before],
    except,
    key: `discontinued:${before.id}`,
    title: `Kajian berhenti: ${before.title}`,
    content: `Kini tidak diadakan lagi, sebelumnya ${schedule(before)} · ${before.place.name}`,
    url: `/tempat/${before.place.id}`,
  });
}

async function announce(
  tx: Tx,
  message: {
    /** Followers of the Places and Speakers of all of these are told. */
    lectures: LectureSchedule[];
    except: string | null;
    key: string;
    title: string;
    content: string;
    url: string;
  },
): Promise<void> {
  const { lectures: list, except, ...notification } = message;
  const recipients = await followersOf(tx, {
    places: list.map((lecture) => lecture.place.id),
    speakers: list.flatMap(speakerIds),
  });
  await enqueue(
    tx,
    recipients
      .filter((id) => id !== except)
      .map((userId) => ({ userId, kind: "schedule_change" as const, ...notification })),
  );
}

const schedule = ({ pattern, timing, place }: LectureSchedule) =>
  scheduleText(pattern, timing, place.zone);
const speakerIds = (lecture: LectureSchedule) => lecture.speakers.map((speaker) => speaker.id);
const speakerNames = (lecture: LectureSchedule) => lecture.speakers.map(speakerName).join(", ");
