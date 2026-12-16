import { lectures, lectureSpeakers, speakers, exceptions, places, type Db } from "@workspace/db";

/**
 * Menanam data langsung ke tabel untuk menyiapkan test, selama prosedur usulan
 * (Tempat, Kajian, Pemateri, Perubahan) belum ada. Hasilnya tetap dibaca lewat router.
 */

export async function tanamTempat(db: Db, data: Partial<typeof places.$inferInsert> = {}) {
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

export async function tanamPemateri(db: Db, data: Partial<typeof speakers.$inferInsert> = {}) {
  const [row] = await db
    .insert(speakers)
    .values({ name: "Ahmad Fauzan", honorific: "Ustadz", gender: "male", ...data })
    .returning();
  return row!;
}

type KajianBaru = Partial<Omit<typeof lectures.$inferInsert, "placeId">> & {
  tempatId: string;
  /** Id Pemateri tetap, sesuai urutan. */
  pemateri?: string[];
};

export async function tanamKajian(
  db: Db,
  { pemateri: daftar = [], tempatId, ...data }: KajianBaru,
) {
  const pola = data.pattern ?? { kind: "weekly", days: ["tuesday"] };
  const [row] = await db
    .insert(lectures)
    .values({
      kind: pola.kind === "one_off" ? "one_off" : "recurring",
      timing: { kind: "fixed", time: "19:30" },
      title: "Kajian Contoh",
      status: "verified",
      ...data,
      placeId: tempatId,
      pattern: pola,
    })
    .returning();
  if (daftar.length) {
    await db.insert(lectureSpeakers).values(
      daftar.map((pemateriId, urutan) => ({
        lectureId: row!.id,
        speakerId: pemateriId,
        position: urutan,
      })),
    );
  }
  return row!;
}

export async function tanamPerubahan(db: Db, data: typeof exceptions.$inferInsert) {
  const [row] = await db.insert(exceptions).values(data).returning();
  return row!;
}
