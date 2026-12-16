const textOr = (v: unknown, fallback: string) => (typeof v === "string" && v ? v : fallback);

/** Isi push dari API (`PushMessage` di packages/api) menjadi argumen `showNotification`. */
export function pushMessage(text: string | undefined): {
  title: string;
  options: NotificationOptions & { data: { url: string } };
} {
  let content: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(text ?? "");
    if (parsed && typeof parsed === "object") content = parsed as Record<string, unknown>;
  } catch {
    // Isi rusak: tetap tampilkan notifikasi umum (push tanpa notifikasi melanggar userVisibleOnly).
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
