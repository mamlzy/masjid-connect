import { lectures, lectureSpeakers, speakers, places } from "@workspace/db";
import { AUDIENCE_LABEL } from "@workspace/db/label";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { setStatus, countConfirmations } from "../confirmation/verification.ts";
import { speakerName, scheduleText } from "../share/text.ts";
import { VISIBLE_LECTURE_AND_PLACE } from "../visibility.ts";
import { proposalKey, loadProposers, type QueueKind } from "./item.ts";

/** Publicly visible Proposed Lectures (not from an On Hold account, and their Place is visible). */
const PENDING = and(eq(lectures.status, "proposed"), VISIBLE_LECTURE_AND_PLACE);

export const lectureQueue: QueueKind = {
  label: "Kajian",

  async count(db) {
    const [r] = await db
      .select({ n: count() })
      .from(lectures)
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(PENDING);
    return r?.n ?? 0;
  },

  async list(db, limit) {
    const rows = await db
      .select({ lecture: lectures, place: { name: places.name, timeZone: places.timeZone } })
      .from(lectures)
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(PENDING)
      .orderBy(asc(lectures.createdAt), asc(lectures.id))
      .limit(limit);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.lecture.id);

    const relations = await db
      .select({ lectureId: lectureSpeakers.lectureId, speakers })
      .from(lectureSpeakers)
      .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
      .where(inArray(lectureSpeakers.lectureId, ids))
      .orderBy(asc(lectureSpeakers.position));
    const speakersByLecture = new Map<string, string[]>();
    for (const r of relations) {
      const name = speakerName(r.speakers) + (r.speakers.status === "proposed" ? " (baru)" : "");
      speakersByLecture.set(r.lectureId, [...(speakersByLecture.get(r.lectureId) ?? []), name]);
    }

    const confirmation = await countConfirmations(db, "lecture", ids);
    const proposer = await loadProposers(
      db,
      rows.map((r) => r.lecture.proposerId),
    );

    return rows.map(({ lecture: k, place: t }) => {
      const speakerList = speakersByLecture.get(k.id);
      const details = [
        { label: "Jadwal", value: scheduleText(k.pattern, k.timing, t.timeZone) },
        ...(speakerList ? [{ label: "Pemateri", value: speakerList.join(", ") }] : []),
        ...(k.topic ? [{ label: "Tema", value: k.topic }] : []),
        { label: "Audiens", value: AUDIENCE_LABEL[k.audience] },
        ...(k.livestreamUrl ? [{ label: "Link live", value: k.livestreamUrl }] : []),
        ...(k.notes ? [{ label: "Catatan", value: k.notes }] : []),
      ];
      return {
        id: k.id,
        title: k.title,
        subtitle: t.name,
        details,
        link: { label: "Lihat Kajian", href: `/kajian/${k.id}` },
        proposer: (k.proposerId && proposer.get(k.proposerId)) || null,
        confirmation: confirmation.get(k.id)!,
        createdAt: k.createdAt.toISOString(),
      };
    });
  },

  /** Through `setStatus`, so new Speakers become Verified too and Rejected counts toward On Hold. */
  async decide(tx, id, decision) {
    const target = await proposalKey(tx, lectures, id);
    await setStatus(tx, "lecture", target, decision === "approve" ? "verified" : "rejected");
  },
};
