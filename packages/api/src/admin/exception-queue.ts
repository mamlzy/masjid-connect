import { lectures, speakers, exceptions, places } from "@workspace/db";
import { EXCEPTION_KIND_LABEL } from "@workspace/db/label";
import { computeOccurrences, formatDate } from "@workspace/schedule";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { countConfirmations, setStatus } from "../confirmation/verification.ts";
import { speakerName, scheduleText } from "../share/text.ts";
import { VISIBLE_LECTURE_AND_PLACE, VISIBLE_EXCEPTION, latLng } from "../visibility.ts";
import { proposalKey, loadProposers, type QueueKind } from "./item.ts";

/** Publicly visible Proposed Exceptions: not from an On Hold account, and their Lecture and Place are visible. */
const PENDING = and(
  eq(exceptions.status, "proposed"),
  VISIBLE_EXCEPTION,
  VISIBLE_LECTURE_AND_PLACE,
);

export const exceptionQueue: QueueKind = {
  label: "Perubahan",

  async count(db) {
    const [r] = await db
      .select({ n: count() })
      .from(exceptions)
      .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(PENDING);
    return r?.n ?? 0;
  },

  async list(db, limit) {
    const rows = await db
      .select({
        exception: exceptions,
        lecture: { title: lectures.title, pattern: lectures.pattern, timing: lectures.timing },
        place: { name: places.name, location: places.location, zone: places.timeZone },
      })
      .from(exceptions)
      .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(PENDING)
      .orderBy(asc(exceptions.createdAt), asc(exceptions.id))
      .limit(limit);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.exception.id);

    // Substitute Speakers, including ones newly proposed with this Exception.
    const speakerId = [...new Set(rows.flatMap((r) => r.exception.speakerIds ?? []))];
    const speakerList = new Map(
      (speakerId.length
        ? await db.select().from(speakers).where(inArray(speakers.id, speakerId))
        : []
      ).map((speaker) => [
        speaker.id,
        speakerName(speaker) + (speaker.status === "proposed" ? " (baru)" : ""),
      ]),
    );

    const confirmation = await countConfirmations(db, "exception", ids);
    const proposer = await loadProposers(
      db,
      rows.map((r) => r.exception.proposerId),
    );

    return rows.map(({ exception: p, lecture: k, place: t }) => {
      const [occurrence] = computeOccurrences({
        lecture: { pattern: k.pattern, timing: k.timing, speakers: [] },
        place: { ...latLng(t.location), timeZone: t.zone },
        range: { from: p.occurrenceDate, until: p.occurrenceDate },
      });
      const originalTime = occurrence
        ? `${occurrence.estimate ? "~" : ""}${occurrence.startTime} ${t.zone}`
        : null;
      const content =
        p.kind === "speaker_changed"
          ? `Ganti Pemateri: ${(p.speakerIds ?? []).map((id) => speakerList.get(id) ?? "?").join(", ")}`
          : p.kind === "time_changed"
            ? `Ganti jam: ${p.time} ${t.zone}`
            : "Libur";
      return {
        id: p.id,
        title: `${EXCEPTION_KIND_LABEL[p.kind]} · ${k.title}`,
        subtitle: t.name,
        details: [
          { label: "Perubahan", value: content },
          {
            label: "Sesi",
            value: formatDate(p.occurrenceDate) + (originalTime ? ` · ${originalTime}` : ""),
          },
          { label: "Jadwal biasa", value: scheduleText(k.pattern, k.timing, t.zone) },
        ],
        link: { label: "Lihat Kajian", href: `/kajian/${p.lectureId}` },
        proposer: (p.proposerId && proposer.get(p.proposerId)) || null,
        confirmation: confirmation.get(p.id)!,
        createdAt: p.createdAt.toISOString(),
      };
    });
  },

  /** Through `setStatus`: Rejected counts toward On Hold, Verified is announced (#22). */
  async decide(tx, id, decision) {
    const target = await proposalKey(tx, exceptions, id);
    await setStatus(tx, "exception", target, decision === "approve" ? "verified" : "rejected");
  },
};
