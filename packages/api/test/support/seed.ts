import { lectures, lectureSpeakers, speakers, exceptions, places, type Db } from "@workspace/db";

/**
 * Seeds data straight into the tables to arrange a test, for as long as there are no
 * propose procedures (Place, Lecture, Speaker, Exception). Results are still read through the router.
 */

export async function seedPlace(db: Db, data: Partial<typeof places.$inferInsert> = {}) {
  const [row] = await db
    .insert(places)
    .values({
      kind: "mosque",
      name: "Masjid Contoh",
      location: { x: 106.8313, y: -6.1702 },
      timeZone: "WIB",
      status: "verified",
      ...data,
    })
    .returning();
  return row!;
}

export async function seedSpeaker(db: Db, data: Partial<typeof speakers.$inferInsert> = {}) {
  const [row] = await db
    .insert(speakers)
    .values({ name: "Ahmad Fauzan", honorific: "Ustadz", gender: "male", ...data })
    .returning();
  return row!;
}

type NewLecture = Partial<Omit<typeof lectures.$inferInsert, "placeId">> & {
  placeId: string;
  /** Ids of the regular Speakers, in order. */
  speakers?: string[];
};

export async function seedLecture(db: Db, { speakers: list = [], placeId, ...data }: NewLecture) {
  const pattern = data.pattern ?? { kind: "weekly", days: ["tuesday"] };
  const [row] = await db
    .insert(lectures)
    .values({
      kind: pattern.kind === "one_off" ? "one_off" : "recurring",
      timing: { kind: "fixed", time: "19:30" },
      title: "Kajian Contoh",
      status: "verified",
      ...data,
      placeId,
      pattern,
    })
    .returning();
  if (list.length) {
    await db.insert(lectureSpeakers).values(
      list.map((speakerId, order) => ({
        lectureId: row!.id,
        speakerId,
        position: order,
      })),
    );
  }
  return row!;
}

export async function seedException(db: Db, data: typeof exceptions.$inferInsert) {
  const [row] = await db.insert(exceptions).values(data).returning();
  return row!;
}
