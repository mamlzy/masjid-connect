import { lectures, lectureSpeakers, speakers, places } from "@workspace/db";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { checkOnHold } from "../confirmation/verification.ts";
import { VISIBLE_LECTURE_AND_PLACE, VISIBLE_SPEAKER } from "../visibility.ts";
import { proposalKey, loadProposers, type QueueKind } from "./item.ts";

/**
 * Proposed Speakers that are not merged and not from an On Hold account. Speakers are not
 * confirmed directly: they become Verified along with their Lecture, or through an Admin.
 */
const PENDING = and(eq(speakers.status, "proposed"), VISIBLE_SPEAKER);

export const speakerQueue: QueueKind = {
  label: "Pemateri",

  async count(db) {
    const [r] = await db.select({ n: count() }).from(speakers).where(PENDING);
    return r?.n ?? 0;
  },

  async list(db, limit) {
    const rows = await db
      .select()
      .from(speakers)
      .where(PENDING)
      .orderBy(asc(speakers.createdAt), asc(speakers.id))
      .limit(limit);
    if (!rows.length) return [];

    const relations = await db
      .select({ speakerId: lectureSpeakers.speakerId, title: lectures.title, place: places.name })
      .from(lectureSpeakers)
      .innerJoin(lectures, eq(lectureSpeakers.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(
        and(
          inArray(
            lectureSpeakers.speakerId,
            rows.map((r) => r.id),
          ),
          VISIBLE_LECTURE_AND_PLACE,
        ),
      )
      .orderBy(asc(lectures.title));
    const thisSpeakersLectures = new Map<string, string[]>();
    for (const r of relations) {
      const text = `${r.title} · ${r.place}`;
      thisSpeakersLectures.set(r.speakerId, [
        ...(thisSpeakersLectures.get(r.speakerId) ?? []),
        text,
      ]);
    }
    const proposer = await loadProposers(
      db,
      rows.map((r) => r.proposerId),
    );

    return rows.map((speaker) => {
      const lectureList = thisSpeakersLectures.get(speaker.id);
      return {
        id: speaker.id,
        title: speaker.honorific ? `${speaker.honorific} ${speaker.name}` : speaker.name,
        subtitle: null,
        details: [
          { label: "Gender", value: speaker.gender === "male" ? "Pria" : "Wanita" },
          ...(speaker.aliases.length
            ? [{ label: "Alias", value: speaker.aliases.join(", ") }]
            : []),
          ...(speaker.links.length ? [{ label: "Link", value: speaker.links.join(", ") }] : []),
          ...(lectureList ? [{ label: "Kajian", value: lectureList.join("; ") }] : []),
        ],
        link: { label: "Lihat profil", href: `/pemateri/${speaker.id}` },
        proposer: (speaker.proposerId && proposer.get(speaker.proposerId)) || null,
        confirmation: null,
        createdAt: speaker.createdAt.toISOString(),
      };
    });
  },

  /** Rejected: the Speaker disappears from public view and counts toward the proposer's On Hold rule. */
  async decide(tx, id, decision) {
    const target = await proposalKey(tx, speakers, id);
    const status = decision === "approve" ? "verified" : "rejected";
    await tx.update(speakers).set({ status }).where(eq(speakers.id, id));
    if (status === "rejected" && target.proposerId) await checkOnHold(tx, target.proposerId);
  },
};
