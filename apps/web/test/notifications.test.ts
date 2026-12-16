import { describe, expect, it } from "vitest";

import { pushReadiness } from "../src/lib/push-readiness.ts";
import { pushMessage } from "../src/sw/push-message.ts";

describe("pushMessage: push payload from the API to a notification", () => {
  it("uses the title, body, tag, and target path", () => {
    expect(
      pushMessage(
        JSON.stringify({
          title: "Libur: Tafsir",
          body: "Sesi Rabu libur.",
          url: "/kajian/1",
          tag: "p:1",
        }),
      ),
    ).toEqual({
      title: "Libur: Tafsir",
      options: {
        body: "Sesi Rabu libur.",
        tag: "p:1",
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        data: { url: "/kajian/1" },
      },
    });
  });

  it.each([
    ["another site", "https://evil.test/x"],
    ["protocol-relative", "//evil.test/x"],
    ["not a path", "javascript:alert(1)"],
  ])("%s target is replaced with Home", (_, url) => {
    expect(pushMessage(JSON.stringify({ title: "x", body: "y", url })).options.data.url).toBe("/");
  });

  it("a broken payload still shows a generic notification", () => {
    expect(pushMessage("bukan json")).toMatchObject({
      title: "Masjid Connect",
      options: { body: "", data: { url: "/" } },
    });
    expect(pushMessage(undefined).title).toBe("Masjid Connect");
  });
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_MODE =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

describe("pushReadiness: can this device subscribe to push?", () => {
  const supported = { maxTouchPoints: 0, standalone: false, hasPush: true };

  it("an iPhone without the web app on the home screen is asked to add it first", () => {
    expect(
      pushReadiness({ ...supported, userAgent: IPHONE, maxTouchPoints: 5, hasPush: false }),
    ).toBe("install_first");
    expect(
      pushReadiness({
        ...supported,
        userAgent: IPAD_DESKTOP_MODE,
        maxTouchPoints: 5,
        hasPush: false,
      }),
    ).toBe("install_first");
  });

  it("an iPhone with the web app installed can", () => {
    expect(
      pushReadiness({ ...supported, userAgent: IPHONE, maxTouchPoints: 5, standalone: true }),
    ).toBe("ready");
  });

  it("Android/desktop with the Push API can; without the Push API it is unsupported", () => {
    expect(pushReadiness({ ...supported, userAgent: ANDROID })).toBe("ready");
    expect(pushReadiness({ ...supported, userAgent: IPAD_DESKTOP_MODE })).toBe("ready");
    expect(pushReadiness({ ...supported, userAgent: ANDROID, hasPush: false })).toBe("unsupported");
  });
});
