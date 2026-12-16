import { readFileSync } from "node:fs";

import { places as placesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { syncArchivePhotos } from "../src/photo/archive.ts";
import { commonsHttp } from "../src/photo/commons.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedPlace } from "./support/seed.ts";

/** A real Commons API response (trimmed) for a Category. */
const CATEGORY_RESPONSE = JSON.parse(
  readFileSync(new URL("./fixtures/commons-category.json", import.meta.url), "utf8"),
);

/** Fake fetch: records requests and answers with `respond(url)`. */
function fakeFetch(respond: (url: URL) => unknown = () => CATEGORY_RESPONSE) {
  const requests: { url: URL; headers: Headers }[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push({ url, headers: new Headers(init?.headers) });
    const content = respond(url);
    if (content instanceof Error) throw content;
    return Response.json(content);
  };
  return { fetch: fetch as typeof globalThis.fetch, requests };
}

describe("Archive Photos", () => {
  const t = useSeam1();

  it("are shown with attribution and license for a Place with a Commons reference", async () => {
    const place = await seedPlace(t.db, { commonsRef: "Category:Istiqlal Mosque" });
    const without = await seedPlace(t.db, { name: "Tanpa Commons", location: { x: 107, y: -6.9 } });
    const { fetch, requests } = fakeFetch();

    await syncArchivePhotos(t.db, commonsHttp({ fetch }), { now: t.clock.now() });

    expect(requests).toHaveLength(1);
    const [{ url, headers }] = [requests[0]!];
    expect(url.origin + url.pathname).toBe("https://commons.wikimedia.org/w/api.php");
    expect(url.searchParams.get("generator")).toBe("categorymembers");
    expect(url.searchParams.get("gcmtitle")).toBe("Category:Istiqlal Mosque");
    expect(headers.get("user-agent")).toMatch(/MasjidConnect/);

    const { archive } = await t.anonymous().photo.place({ placeId: place.id });
    // Non-image files (audio) are skipped.
    expect(archive).toEqual([
      {
        file: "Barack Obama's limousine at Istiqlal Mosque.jpg",
        thumbnail:
          "https://commons.wikimedia.org/wiki/Special:FilePath/Barack_Obama's_limousine_at_Istiqlal_Mosque.jpg?width=640",
        page: "https://commons.wikimedia.org/wiki/File:Barack_Obama%27s_limousine_at_Istiqlal_Mosque.jpg",
        author: "Pete Souza",
        license: "Public domain",
        licenseUrl: null,
        width: 4096,
        height: 2731,
      },
      {
        file: "Ablution fountain Istiqlal Mosque Jakarta.jpg",
        thumbnail:
          "https://commons.wikimedia.org/wiki/Special:FilePath/Ablution_fountain_Istiqlal_Mosque_Jakarta.jpg?width=640",
        page: "https://commons.wikimedia.org/wiki/File:Ablution_fountain_Istiqlal_Mosque_Jakarta.jpg",
        author: "Aisha Tanduk",
        license: "CC BY-SA 4.0",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
        width: 3072,
        height: 4080,
      },
    ]);
    expect((await t.anonymous().photo.place({ placeId: without.id })).archive).toEqual([]);
  });

  it("only re-fetches new or changed references, and drops removed ones", async () => {
    const place = await seedPlace(t.db, { commonsRef: "Category:Istiqlal Mosque" });
    const singleFile = {
      query: { pages: [{ ...CATEGORY_RESPONSE.query.pages[1], title: "File:Menara.jpg" }] },
    };
    const { fetch, requests } = fakeFetch((url) =>
      url.searchParams.get("titles") === "File:Menara.jpg" ? singleFile : CATEGORY_RESPONSE,
    );
    const source = commonsHttp({ fetch });
    const sync = () => syncArchivePhotos(t.db, source, { now: t.clock.now() });
    const archive = async () =>
      (await t.anonymous().photo.place({ placeId: place.id })).archive.map((photo) => photo.file);

    expect(await sync()).toEqual({ synced: 1, cleaned: 0, failed: 0 });
    expect(await sync()).toEqual({ synced: 0, cleaned: 0, failed: 0 });
    expect(requests).toHaveLength(1);

    // A re-import or an Edit Proposal replaces the reference.
    const replace = (commonsRef: string | null) =>
      t.db.update(placesTable).set({ commonsRef }).where(eq(placesTable.id, place.id));
    await replace("File:Menara.jpg");
    expect(await sync()).toMatchObject({ synced: 1 });
    expect(requests.at(-1)!.url.searchParams.get("titles")).toBe("File:Menara.jpg");
    expect(await archive()).toEqual(["Menara.jpg"]);

    await replace(null);
    expect(await sync()).toEqual({ synced: 0, cleaned: 1, failed: 0 });
    expect(await archive()).toEqual([]);
  });

  it("a Place that failed to fetch is retried on the next sync", async () => {
    const place = await seedPlace(t.db, { commonsRef: "Category:Istiqlal Mosque" });
    let disconnect = true;
    const { fetch } = fakeFetch(() => (disconnect ? new Error("network down") : CATEGORY_RESPONSE));
    const sync = () => syncArchivePhotos(t.db, commonsHttp({ fetch }), { now: t.clock.now() });

    expect(await sync()).toEqual({ synced: 0, cleaned: 0, failed: 1 });
    disconnect = false;
    expect(await sync()).toEqual({ synced: 1, cleaned: 0, failed: 0 });
    expect((await t.anonymous().photo.place({ placeId: place.id })).archive).toHaveLength(2);
  });
});
