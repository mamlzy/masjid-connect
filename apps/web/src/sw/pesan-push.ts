const teksAtau = (v: unknown, cadangan: string) => (typeof v === "string" && v ? v : cadangan);

/** Isi push dari API (`PushMessage` di packages/api) menjadi argumen `showNotification`. */
export function pesanPush(teks: string | undefined): {
  title: string;
  options: NotificationOptions & { data: { url: string } };
} {
  let isi: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(teks ?? "");
    if (parsed && typeof parsed === "object") isi = parsed as Record<string, unknown>;
  } catch {
    // Isi rusak: tetap tampilkan notifikasi umum (push tanpa notifikasi melanggar userVisibleOnly).
  }
  const url = typeof isi.url === "string" && /^\/(?!\/)/.test(isi.url) ? isi.url : "/";
  return {
    title: teksAtau(isi.title, "Masjid Connect"),
    options: {
      body: teksAtau(isi.body, ""),
      ...(typeof isi.tag === "string" ? { tag: isi.tag } : {}),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url },
    },
  };
}
