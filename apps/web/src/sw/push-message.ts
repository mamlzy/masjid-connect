const textOr = (v: unknown, fallback: string) => (typeof v === "string" && v ? v : fallback);

/** Push payload from the API (`PushMessage` in packages/api) as `showNotification` arguments. */
export function pushMessage(text: string | undefined): {
  title: string;
  options: NotificationOptions & { data: { url: string } };
} {
  let content: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(text ?? "");
    if (parsed && typeof parsed === "object") content = parsed as Record<string, unknown>;
  } catch {
    // Broken payload: still show a generic notification (no notification breaks userVisibleOnly).
  }
  const url = typeof content.url === "string" && /^\/(?!\/)/.test(content.url) ? content.url : "/";
  return {
    title: textOr(content.title, "Masjid Connect"),
    options: {
      body: textOr(content.body, ""),
      ...(typeof content.tag === "string" ? { tag: content.tag } : {}),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url },
    },
  };
}
