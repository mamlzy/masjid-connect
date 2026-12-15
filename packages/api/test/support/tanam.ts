import { kajian, kajianPemateri, pemateri, perubahan, tempat, type Db } from "@workspace/db";

/**
 * Menanam data langsung ke tabel untuk menyiapkan test, selama prosedur usulan
 * (Tempat, Kajian, Pemateri, Perubahan) belum ada. Hasilnya tetap dibaca lewat router.
 */

export async function tanamTempat(db: Db, data: Partial<typeof tempat.$inferInsert> = {}) {
  const [row] = await db
    .insert(tempat)
    .values({
      jenis: "masjid",
      nama: "Masjid Contoh",
      lokasi: { x: 106.8313, y: -6.1702 },
      zonaWaktu: "WIB",
      status: "terverifikasi",
      ...data,
    })
    .returning();
  return row!;
}

export async function tanamPemateri(db: Db, data: Partial<typeof pemateri.$inferInsert> = {}) {
  const [row] = await db
    .insert(pemateri)
    .values({ nama: "Ahmad Fauzan", gelar: "Ustadz", gender: "pria", ...data })
    .returning();
  return row!;
}

type KajianBaru = Partial<Omit<typeof kajian.$inferInsert, "tempatId">> & {
  tempatId: string;
  /** Id Pemateri tetap, sesuai urutan. */
  pemateri?: string[];
};

export async function tanamKajian(db: Db, { pemateri: daftar = [], ...data }: KajianBaru) {
  const pola = data.pola ?? { jenis: "mingguan", hari: ["selasa"] };
  const [row] = await db
    .insert(kajian)
    .values({
      jenis: pola.jenis === "sekali" ? "sekali" : "rutin",
      waktu: { jenis: "jam", jam: "19:30" },
      judul: "Kajian Contoh",
      status: "terverifikasi",
      ...data,
      pola,
    })
    .returning();
  if (daftar.length) {
    await db
      .insert(kajianPemateri)
      .values(daftar.map((pemateriId, urutan) => ({ kajianId: row!.id, pemateriId, urutan })));
  }
  return row!;
}

export async function tanamPerubahan(db: Db, data: typeof perubahan.$inferInsert) {
  const [row] = await db.insert(perubahan).values(data).returning();
  return row!;
}
