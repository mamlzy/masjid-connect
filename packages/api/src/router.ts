import { adminRouter } from "./admin/router.ts";
import { bagikanRouter } from "./bagikan/router.ts";
import { cariRouter } from "./cari/router.ts";
import { fotoRouter } from "./foto/router.ts";
import { ikutiRouter } from "./ikuti/router.ts";
import { kajianRouter } from "./kajian/router.ts";
import { kajiankuRouter } from "./kajianku/router.ts";
import { kehadiranRouter } from "./kehadiran/router.ts";
import { konfirmasiRouter } from "./konfirmasi/router.ts";
import { kontribusiRouter } from "./lencana/router.ts";
import { notifikasiRouter } from "./notifikasi/router.ts";
import { osmRouter } from "./osm/router.ts";
import { pemateriRouter } from "./pemateri/router.ts";
import { pengaturanRouter } from "./pengaturan/router.ts";
import { perubahanRouter } from "./perubahan/router.ts";
import { petaRouter } from "./peta/router.ts";
import { profilRouter } from "./profil/router.ts";
import { sesiRouter } from "./sesi/router.ts";
import { tempatRouter } from "./tempat/router.ts";
import { usulanEditRouter } from "./usulan-edit/router.ts";
import { usulanRouter } from "./usulan/router.ts";

export const router = {
  peta: petaRouter,
  tempat: tempatRouter,
  osm: osmRouter,
  profil: profilRouter,
  cari: cariRouter,
  pemateri: pemateriRouter,
  ikuti: ikutiRouter,
  kajianku: kajiankuRouter,
  kehadiran: kehadiranRouter,
  sesi: sesiRouter,
  bagikan: bagikanRouter,
  kajian: kajianRouter,
  usulan: usulanRouter,
  konfirmasi: konfirmasiRouter,
  pengaturan: pengaturanRouter,
  admin: adminRouter,
  perubahan: perubahanRouter,
  notifikasi: notifikasiRouter,
  usulanEdit: usulanEditRouter,
  foto: fotoRouter,
  kontribusi: kontribusiRouter,
};

export type AppRouter = typeof router;
