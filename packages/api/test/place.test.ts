import { seedSample } from "@workspace/db";
import { SAMPLE_PLACE } from "@workspace/db/samples";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";

describe("tempat.detail", () => {
  const t = useSeam1();

  it("menampilkan Tempat contoh kepada pengunjung anonim", async () => {
    await seedSample(t.db);

    const place = await t.anonymous().place.detail({ id: SAMPLE_PLACE.id });

    expect(place).toMatchObject({
      id: SAMPLE_PLACE.id,
      kind: "mosque",
      name: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma, Pasar Baru, Sawah Besar, Jakarta Pusat",
      location: { lng: 106.8313, lat: -6.1702 },
      timeZone: "WIB",
      status: "verified",
      osm: { type: "relation", id: 9_627_236 },
      commonsRef: "Category:Istiqlal Mosque",
    });
  });

  it("menolak dengan NOT_FOUND bila Tempat tidak ada", async () => {
    await expect(
      t.anonymous().place.detail({ id: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("menolak id yang bukan UUID dengan BAD_REQUEST", async () => {
    await expect(t.anonymous().place.detail({ id: "istiqlal" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
