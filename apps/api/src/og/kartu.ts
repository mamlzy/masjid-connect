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

const WIDTH = 1200;
const HEIGHT = 630;

const COLORS = {
  primary: "#1E9E5A",
  primaryInk: "#157845",
  background: "#F7F3EA",
  surface: "#FFFDF8",
  rule: "#E7DFCF",
  ink: "#1E2823",
  redup: "#6A746E",
  gold: "#B8901C",
  softGold: "#F5EACB",
} as const;

const require = createRequire(import.meta.url);
const loadFont = (subset: string, weight: 500 | 700 | 800): Font => ({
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
  ([500, 700, 800] as const).map((weight) => loadFont(subset, weight)),
);

/** Ikon garis (bentuk lucide) sebagai data URI, karena satori menggambar <img> SVG. */
function icon(content: string, color: string, size: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
  return el("img", {
    src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
    width: size,
    height: size,
    style: { flexShrink: 0 },
  });
}

const ICONS = {
  time: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  speakers: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  verified:
    '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
};

/** Ornamen geometri tipis untuk header (sama dengan prototipe). */
const ORNAMENT = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="120"><defs><pattern id="o" width="44" height="44" patternUnits="userSpaceOnUse"><g fill="none" stroke="#fff" stroke-width="1.2" opacity="0.14"><rect x="12" y="12" width="20" height="20"/><rect x="12" y="12" width="20" height="20" transform="rotate(45 22 22)"/><circle cx="22" cy="22" r="4"/></g></pattern></defs><rect width="100%" height="100%" fill="url(#o)"/></svg>`,
).toString("base64")}`;

type Style = Record<string, string | number>;
type Node = { type: string; props: Record<string, unknown> };
type Child = Node | string | null | false;

function el(type: string, props: Record<string, unknown>, ...children: Child[]): Node {
  const child = children.filter((c): c is Node | string => Boolean(c));
  return { type, props: { ...props, children: child.length === 1 ? child[0] : child } };
}
const div = (style: Style, ...children: Child[]) =>
  el("div", { style: { display: "flex", ...style } }, ...children);

/** Teks satu baris yang dipotong dengan "…" bila terlalu panjang. */
const singleLine = (style: Style, text: string) =>
  div({ overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", ...style }, text);

function layout(card: KartuOg): Node {
  const multiLine = card.lines.length > 1;
  const placeFooter = card.place !== card.title;

  const header = div(
    {
      position: "relative",
      height: 112,
      padding: "0 56px",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: COLORS.primary,
      color: "#FFFFFF",
    },
    el("img", {
      src: ORNAMENT,
      width: WIDTH,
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
      card.label,
    ),
  );

  const title = div(
    {
      display: "block",
      fontSize: multiLine ? 56 : 64,
      fontWeight: 800,
      lineHeight: 1.12,
      letterSpacing: -1.5,
      color: COLORS.ink,
      lineClamp: 2,
    },
    card.title,
  );

  const subtitle = card.subtitle
    ? div(
        { alignItems: "center", gap: 14, marginTop: 14 },
        icon(placeFooter ? ICONS.speakers : ICONS.pin, COLORS.primaryInk, 32),
        singleLine({ fontSize: 32, fontWeight: 700, color: COLORS.primaryInk }, card.subtitle),
      )
    : null;

  const schedule = card.lines.length
    ? div(
        {
          flexDirection: "column",
          gap: 12,
          marginTop: 28,
          padding: "22px 28px",
          borderRadius: 28,
          backgroundColor: COLORS.surface,
          border: `2px solid ${COLORS.rule}`,
        },
        ...card.lines.map((line) => {
          // "+N kajian lain": ringkasan, bukan jadwal.
          const summary = line.startsWith("+");
          const size = multiLine ? 28 : 34;
          return div(
            { alignItems: "center", gap: 16 },
            summary ? div({ width: size, flexShrink: 0 }) : icon(ICONS.time, COLORS.primary, size),
            singleLine(
              {
                fontSize: size,
                fontWeight: summary ? 500 : 700,
                color: summary ? COLORS.redup : COLORS.ink,
              },
              line,
            ),
          );
        }),
      )
    : null;

  const footer = div(
    { alignItems: "center", justifyContent: "space-between", gap: 24, marginTop: "auto" },
    placeFooter
      ? div(
          { alignItems: "center", gap: 12, minWidth: 0, flex: 1 },
          icon(ICONS.pin, COLORS.redup, 30),
          singleLine(
            { fontSize: 28, fontWeight: 500, color: COLORS.redup },
            [card.place, card.address].filter(Boolean).join(" · "),
          ),
        )
      : div({ flex: 1 }),
    card.verified
      ? div(
          {
            alignItems: "center",
            gap: 10,
            flexShrink: 0,
            padding: "8px 18px",
            borderRadius: 999,
            backgroundColor: COLORS.softGold,
            color: COLORS.gold,
            fontSize: 24,
            fontWeight: 700,
          },
          icon(ICONS.verified, COLORS.gold, 26),
          "Terverifikasi",
        )
      : null,
  );

  return div(
    {
      width: WIDTH,
      height: HEIGHT,
      flexDirection: "column",
      backgroundColor: COLORS.background,
      fontFamily: "Plus Jakarta Sans",
    },
    header,
    div(
      { flex: 1, flexDirection: "column", padding: "44px 56px 40px" },
      title,
      subtitle,
      schedule,
      footer,
    ),
  );
}

/** Kartu preview share sebagai PNG 1200x630. */
export async function cardImage(card: KartuOg): Promise<Uint8Array> {
  // satori menerima pohon elemen berbentuk React tanpa React itu sendiri.
  const svg = await satori(layout(card) as unknown as Parameters<typeof satori>[0], {
    width: WIDTH,
    height: HEIGHT,
    fonts: FONT,
  });
  return new Resvg(svg, { fitTo: { mode: "original" } }).render().asPng();
}
