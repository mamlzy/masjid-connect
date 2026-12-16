import { readFileSync } from "node:fs";

import { places as tabelTempat } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { sinkronkanFotoArsip } from "../src/foto/arsip.ts";
import { commonsHttp } from "../src/foto/commons.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";

/** Jawaban asli API Commons (dipangkas) untuk sebuah Category. */
const JAWABAN_KATEGORI = JSON.parse(
  readFileSync(new URL("./fixtures/commons-kategori.json", import.meta.url), "utf8"),
);

/** fetch palsu: mencatat permintaan dan menjawab dengan `jawab(url)`. */
function fetchPalsu(jawab: (url: URL) => unknown = () => JAWABAN_KATEGORI) {
  const permintaan: { url: URL; headers: Headers }[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    permintaan.push({ url, headers: new Headers(init?.headers) });
    const isi = jawab(url);
    if (isi instanceof Error) throw isi;
    return Response.json(isi);
  };
  return { fetch: fetch as typeof globalThis.fetch, permintaan };
}

describe("Foto Arsip", () => {
  const t = useSeam1();

  it("tampil dengan atribusi dan lisensi untuk Tempat yang punya referensi Commons", async () => {
    const tempat = await tanamTempat(t.db, { commonsRef: "Category:Istiqlal Mosque" });
    const tanpa = await tanamTempat(t.db, { name: "Tanpa Commons", location: { x: 107, y: -6.9 } });
    const { fetch, permintaan } = fetchPalsu();

    await sinkronkanFotoArsip(t.db, commonsHttp({ fetch }), { waktu: t.clock.now() });

    expect(permintaan).toHaveLength(1);
    const [{ url, headers }] = [permintaan[0]!];
    expect(url.origin + url.pathname).toBe("https://commons.wikimedia.org/w/api.php");
    expect(url.searchParams.get("generator")).toBe("categorymembers");
    expect(url.searchParams.get("gcmtitle")).toBe("Category:Istiqlal Mosque");
    expect(headers.get("user-agent")).toMatch(/MasjidConnect/);

    const { arsip } = await t.anonim().foto.tempat({ tempatId: tempat.id });
    // Berkas non-gambar (audio) dilewati.
    expect(arsip).toEqual([
      {
        berkas: "Barack Obama's limousine at Istiqlal Mosque.jpg",
        thumbnail:
          "https://commons.wikimedia.org/wiki/Special:FilePath/Barack_Obama's_limousine_at_Istiqlal_Mosque.jpg?width=640",
        halaman:
          "https://commons.wikimedia.org/wiki/File:Barack_Obama%27s_limousine_at_Istiqlal_Mosque.jpg",
        pembuat: "Pete Souza",
        lisensi: "Public domain",
        lisensiUrl: null,
        lebar: 4096,
        tinggi: 2731,
      },
      {
        berkas: "Ablution fountain Istiqlal Mosque Jakarta.jpg",
        thumbnail:
          "https://commons.wikimedia.org/wiki/Special:FilePath/Ablution_fountain_Istiqlal_Mosque_Jakarta.jpg?width=640",
        halaman:
          "https://commons.wikimedia.org/wiki/File:Ablution_fountain_Istiqlal_Mosque_Jakarta.jpg",
        pembuat: "Aisha Tanduk",
        lisensi: "CC BY-SA 4.0",
        lisensiUrl: "https://creativecommons.org/licenses/by-sa/4.0",
        lebar: 3072,
        tinggi: 4080,
      },
    ]);
    expect((await t.anonim().foto.tempat({ tempatId: tanpa.id })).arsip).toEqual([]);
  });

  it("hanya menelusuri ulang referensi yang baru atau berubah, dan membuang yang hilang", async () => {
    const tempat = await tanamTempat(t.db, { commonsRef: "Category:Istiqlal Mosque" });
    const satuBerkas = {
      query: { pages: [{ ...JAWABAN_KATEGORI.query.pages[1], title: "File:Menara.jpg" }] },
    };
    const { fetch, permintaan } = fetchPalsu((url) =>
      url.searchParams.get("titles") === "File:Menara.jpg" ? satuBerkas : JAWABAN_KATEGORI,
    );
    const sumber = commonsHttp({ fetch });
    const sinkron = () => sinkronkanFotoArsip(t.db, sumber, { waktu: t.clock.now() });
    const arsip = async () =>
      (await t.anonim().foto.tempat({ tempatId: tempat.id })).arsip.map((a) => a.berkas);

    expect(await sinkron()).toEqual({ disinkron: 1, dibersihkan: 0, gagal: 0 });
    expect(await sinkron()).toEqual({ disinkron: 0, dibersihkan: 0, gagal: 0 });
    expect(permintaan).toHaveLength(1);

    // Impor ulang atau Usulan Edit mengganti referensinya.
    const ganti = (referensiCommons: string | null) =>
      t.db
        .update(tabelTempat)
        .set({ commonsRef: referensiCommons })
        .where(eq(tabelTempat.id, tempat.id));
    await ganti("File:Menara.jpg");
    expect(await sinkron()).toMatchObject({ disinkron: 1 });
    expect(permintaan.at(-1)!.url.searchParams.get("titles")).toBe("File:Menara.jpg");
    expect(await arsip()).toEqual(["Menara.jpg"]);

    await ganti(null);
    expect(await sinkron()).toEqual({ disinkron: 0, dibersihkan: 1, gagal: 0 });
    expect(await arsip()).toEqual([]);
  });

  it("Tempat yang gagal ditelusuri dicoba lagi pada sinkron berikutnya", async () => {
    const tempat = await tanamTempat(t.db, { commonsRef: "Category:Istiqlal Mosque" });
    let putus = true;
    const { fetch } = fetchPalsu(() => (putus ? new Error("jaringan putus") : JAWABAN_KATEGORI));
    const sinkron = () =>
      sinkronkanFotoArsip(t.db, commonsHttp({ fetch }), { waktu: t.clock.now() });

    expect(await sinkron()).toEqual({ disinkron: 0, dibersihkan: 0, gagal: 1 });
    putus = false;
    expect(await sinkron()).toEqual({ disinkron: 1, dibersihkan: 0, gagal: 0 });
    expect((await t.anonim().foto.tempat({ tempatId: tempat.id })).arsip).toHaveLength(2);
  });
});
