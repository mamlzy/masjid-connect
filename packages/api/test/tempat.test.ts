import { seedContoh } from "@workspace/db";
import { TEMPAT_CONTOH } from "@workspace/db/contoh";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";

describe("tempat.detail", () => {
  const t = useSeam1();

  it("menampilkan Tempat contoh kepada pengunjung anonim", async () => {
    await seedContoh(t.db);

    const tempat = await t.anonim().tempat.detail({ id: TEMPAT_CONTOH.id });

    expect(tempat).toMatchObject({
      id: TEMPAT_CONTOH.id,
      jenis: "masjid",
      nama: "Masjid Istiqlal",
      alamat: "Jl. Taman Wijaya Kusuma, Pasar Baru, Sawah Besar, Jakarta Pusat",
      lokasi: { lng: 106.8313, lat: -6.1702 },
      zonaWaktu: "WIB",
      status: "terverifikasi",
      osm: { tipe: "relation", id: 9_627_236 },
      referensiCommons: "Category:Istiqlal Mosque",
    });
  });

  it("menolak dengan NOT_FOUND bila Tempat tidak ada", async () => {
    await expect(
      t.anonim().tempat.detail({ id: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("menolak id yang bukan UUID dengan BAD_REQUEST", async () => {
    await expect(t.anonim().tempat.detail({ id: "istiqlal" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
