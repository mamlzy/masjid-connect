import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { Resvg } from "@resvg/resvg-js";
import type { KartuOg } from "@workspace/api";
import satori, { type Font } from "satori";

/**
 * Kartu preview share 1200x630 bergaya proyek (palet Hijau Daun, krem, sudut besar,
 * ornamen geometri tipis hanya di header, tanpa gradient). Dibuat di server sendiri:
 * satori (layout -> SVG) lalu resvg (SVG -> PNG). Tanpa layanan berbayar (ADR 0001).
 */

const LEBAR = 1200;
const TINGGI = 630;

const WARNA = {
  primary: "#1E9E5A",
  primaryInk: "#157845",
  latar: "#F7F3EA",
  permukaan: "#FFFDF8",
  garis: "#E7DFCF",
  tinta: "#1E2823",
  redup: "#6A746E",
  emas: "#B8901C",
  emasLembut: "#F5EACB",
} as const;

const require = createRequire(import.meta.url);
const muatFont = (subset: string, weight: 500 | 700 | 800): Font => ({
  name: "Plus Jakarta Sans",
  weight,
  style: "normal",
  data: readFileSync(
    require.resolve(
      `@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-${subset}-${weight}-normal.woff`,
    ),
  ),
});
const FONT: Font[] = (["latin", "latin-ext"] as const).flatMap((subset) =>
  ([500, 700, 800] as const).map((weight) => muatFont(subset, weight)),
);

/** Ikon garis (bentuk lucide) sebagai data URI, karena satori menggambar <img> SVG. */
function ikon(isi: string, warna: string, ukuran: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${warna}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${isi}</svg>`;
  return el("img", {
    src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
    width: ukuran,
    height: ukuran,
    style: { flexShrink: 0 },
  });
}

const IKON = {
  jam: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  pemateri: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  terverifikasi:
    '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
};

/** Ornamen geometri tipis untuk header (sama dengan prototipe). */
const ORNAMEN = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="120"><defs><pattern id="o" width="44" height="44" patternUnits="userSpaceOnUse"><g fill="none" stroke="#fff" stroke-width="1.2" opacity="0.14"><rect x="12" y="12" width="20" height="20"/><rect x="12" y="12" width="20" height="20" transform="rotate(45 22 22)"/><circle cx="22" cy="22" r="4"/></g></pattern></defs><rect width="100%" height="100%" fill="url(#o)"/></svg>`,
).toString("base64")}`;

type Gaya = Record<string, string | number>;
type Simpul = { type: string; props: Record<string, unknown> };
type Anak = Simpul | string | null | false;

function el(type: string, props: Record<string, unknown>, ...children: Anak[]): Simpul {
  const anak = children.filter((c): c is Simpul | string => Boolean(c));
  return { type, props: { ...props, children: anak.length === 1 ? anak[0] : anak } };
}
const div = (style: Gaya, ...children: Anak[]) =>
  el("div", { style: { display: "flex", ...style } }, ...children);

/** Teks satu baris yang dipotong dengan "…" bila terlalu panjang. */
const satuBaris = (style: Gaya, teks: string) =>
  div({ overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", ...style }, teks);

function tata(kartu: KartuOg): Simpul {
  const banyakBaris = kartu.baris.length > 1;
  const footerTempat = kartu.tempat !== kartu.judul;

  const header = div(
    {
      position: "relative",
      height: 112,
      padding: "0 56px",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: WARNA.primary,
      color: "#FFFFFF",
    },
    el("img", {
      src: ORNAMEN,
      width: LEBAR,
      height: 112,
      style: { position: "absolute", top: 0, left: 0 },
    }),
    div({ fontSize: 34, fontWeight: 800, letterSpacing: -0.5 }, "Masjid Connect"),
    div(
      {
        padding: "10px 22px",
        borderRadius: 999,
        backgroundColor: "rgba(255,255,255,0.18)",
        fontSize: 26,
        fontWeight: 700,
      },
      kartu.label,
    ),
  );

  const judul = div(
    {
      display: "block",
      fontSize: banyakBaris ? 56 : 64,
      fontWeight: 800,
      lineHeight: 1.12,
      letterSpacing: -1.5,
      color: WARNA.tinta,
      lineClamp: 2,
    },
    kartu.judul,
  );

  const subjudul = kartu.subjudul
    ? div(
        { alignItems: "center", gap: 14, marginTop: 14 },
        ikon(footerTempat ? IKON.pemateri : IKON.pin, WARNA.primaryInk, 32),
        satuBaris({ fontSize: 32, fontWeight: 700, color: WARNA.primaryInk }, kartu.subjudul),
      )
    : null;

  const jadwal = kartu.baris.length
    ? div(
        {
          flexDirection: "column",
          gap: 12,
          marginTop: 28,
          padding: "22px 28px",
          borderRadius: 28,
          backgroundColor: WARNA.permukaan,
          border: `2px solid ${WARNA.garis}`,
        },
        ...kartu.baris.map((baris) => {
          // "+N kajian lain": ringkasan, bukan jadwal.
          const ringkasan = baris.startsWith("+");
          const ukuran = banyakBaris ? 28 : 34;
          return div(
            { alignItems: "center", gap: 16 },
            ringkasan
              ? div({ width: ukuran, flexShrink: 0 })
              : ikon(IKON.jam, WARNA.primary, ukuran),
            satuBaris(
              {
                fontSize: ukuran,
                fontWeight: ringkasan ? 500 : 700,
                color: ringkasan ? WARNA.redup : WARNA.tinta,
              },
              baris,
            ),
          );
        }),
      )
    : null;

  const kaki = div(
    { alignItems: "center", justifyContent: "space-between", gap: 24, marginTop: "auto" },
    footerTempat
      ? div(
          { alignItems: "center", gap: 12, minWidth: 0, flex: 1 },
          ikon(IKON.pin, WARNA.redup, 30),
          satuBaris(
            { fontSize: 28, fontWeight: 500, color: WARNA.redup },
            [kartu.tempat, kartu.alamat].filter(Boolean).join(" · "),
          ),
        )
      : div({ flex: 1 }),
    kartu.terverifikasi
      ? div(
          {
            alignItems: "center",
            gap: 10,
            flexShrink: 0,
            padding: "8px 18px",
            borderRadius: 999,
            backgroundColor: WARNA.emasLembut,
            color: WARNA.emas,
            fontSize: 24,
            fontWeight: 700,
          },
          ikon(IKON.terverifikasi, WARNA.emas, 26),
          "Terverifikasi",
        )
      : null,
  );

  return div(
    {
      width: LEBAR,
      height: TINGGI,
      flexDirection: "column",
      backgroundColor: WARNA.latar,
      fontFamily: "Plus Jakarta Sans",
    },
    header,
    div(
      { flex: 1, flexDirection: "column", padding: "44px 56px 40px" },
      judul,
      subjudul,
      jadwal,
      kaki,
    ),
  );
}

/** Kartu preview share sebagai PNG 1200x630. */
export async function gambarKartu(kartu: KartuOg): Promise<Uint8Array> {
  // satori menerima pohon elemen berbentuk React tanpa React itu sendiri.
  const svg = await satori(tata(kartu) as unknown as Parameters<typeof satori>[0], {
    width: LEBAR,
    height: TINGGI,
    fonts: FONT,
  });
  return new Resvg(svg, { fitTo: { mode: "original" } }).render().asPng();
}
