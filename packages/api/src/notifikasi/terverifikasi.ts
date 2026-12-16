import { lectures, exceptions, places, editProposals, type Tx } from "@workspace/db";
import { EXCEPTION_KIND_LABEL } from "@workspace/db/label";
import { eq } from "drizzle-orm";

import type { JenisTarget } from "../konfirmasi/target.ts";
import { antrekan } from "./antrean.ts";

/** Nama Usulan untuk isi notifikasi dan halaman tujuannya, per jenis target Konfirmasi. */
const USULAN: Record<JenisTarget, (tx: Tx, id: string) => Promise<{ nama: string; url: string }>> =
  {
    async lecture(tx, id) {
      const [k] = await tx
        .select({ judul: lectures.title })
        .from(lectures)
        .where(eq(lectures.id, id));
      return { nama: `Kajian “${k!.judul}”`, url: `/kajian/${id}` };
    },
    async place(tx, id) {
      const [t] = await tx.select({ nama: places.name }).from(places).where(eq(places.id, id));
      return { nama: `Tempat “${t!.nama}”`, url: `/tempat/${id}` };
    },
    async exception(tx, id) {
      const [p] = await tx
        .select({ jenis: exceptions.kind, kajianId: lectures.id, judul: lectures.title })
        .from(exceptions)
        .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
        .where(eq(exceptions.id, id));
      return {
        nama: `Perubahan “${EXCEPTION_KIND_LABEL[p!.jenis]} · ${p!.judul}”`,
        url: `/kajian/${p!.kajianId}`,
      };
    },
    async edit_proposal(tx, id) {
      const [u] = await tx
        .select({
          kajianId: editProposals.lectureId,
          tempatId: editProposals.placeId,
          judul: lectures.title,
          namaTempat: places.name,
        })
        .from(editProposals)
        .leftJoin(lectures, eq(editProposals.lectureId, lectures.id))
        .leftJoin(places, eq(editProposals.placeId, places.id))
        .where(eq(editProposals.id, id));
      return u!.kajianId
        ? { nama: `Usulan Edit Kajian “${u!.judul}”`, url: `/kajian/${u!.kajianId}` }
        : { nama: `Usulan Edit Tempat “${u!.namaTempat}”`, url: `/tempat/${u!.tempatId}` };
    },
  };

/** Antrekan "Usulanmu Terverifikasi" untuk pengusulnya. Dipanggil dari `ubahStatus`. */
export async function kabarkanTerverifikasi(
  tx: Tx,
  jenis: JenisTarget,
  target: { id: string; pengusulId: string | null },
): Promise<void> {
  if (!target.pengusulId) return;
  const { nama, url } = await USULAN[jenis](tx, target.id);
  await antrekan(tx, [
    {
      penggunaId: target.pengusulId,
      jenis: "verified",
      kunci: `terverifikasi:${jenis}:${target.id}`,
      judul: "Usulanmu Terverifikasi",
      isi: `${nama} kini Terverifikasi. Terima kasih atas kontribusimu!`,
      url,
    },
  ]);
}
