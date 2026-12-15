import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { JenisNotifikasi } from "@workspace/db/notifikasi";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { cn } from "@workspace/ui/lib/utils";
import { Bell, BellOff, Share } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { kesiapanPushIni } from "@/lib/kesiapan-push";
import { orpc } from "@/lib/orpc";

const JENIS: { jenis: JenisNotifikasi; label: string; keterangan: string }[] = [
  {
    jenis: "perubahan",
    label: "Perubahan",
    keterangan: "Sesi yang kamu ikuti libur, ganti Pemateri, atau ganti jam",
  },
  { jenis: "pengingat", label: "Pengingat", keterangan: "1 jam sebelum Sesi yang kamu ikuti" },
  {
    jenis: "terverifikasi",
    label: "Usulanmu Terverifikasi",
    keterangan: "Saat usulanmu dibenarkan",
  },
  { jenis: "kajian_baru", label: "Kajian baru", keterangan: "Dari Pemateri yang kamu ikuti" },
];

const tanpaLangganan = () => () => {};

/** Langganan push perangkat ini (null = belum), setelah service worker siap. */
async function langgananIni(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function base64UrlKeBytes(teks: string): Uint8Array<ArrayBuffer> {
  const b64 = (teks + "=".repeat((4 - (teks.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/**
 * Kartu Notifikasi di Profil: izin diminta di sini (dengan konteks), langganan per
 * perangkat, dan nyala/mati per jenis. Di iPhone yang belum memasang web, tampil petunjuk
 * pemasangan ke homescreen.
 */
export function PengaturanNotifikasi() {
  const queryClient = useQueryClient();
  // Baru diketahui di klien; SSR dan hidrasi merender keadaan "memuat".
  const kesiapan = useSyncExternalStore(tanpaLangganan, kesiapanPushIni, () => null);
  const [endpoint, setEndpoint] = useState<string | undefined>();
  const [endpointDicek, setEndpointDicek] = useState(false);
  const [izinBaru, setIzin] = useState<NotificationPermission | null>(null);
  const izin = izinBaru ?? (kesiapan === "siap" ? Notification.permission : null);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    if (kesiapan !== "siap") return;
    void langgananIni()
      .then((s) => setEndpoint(s?.endpoint))
      .catch(() => undefined)
      .finally(() => setEndpointDicek(true));
  }, [kesiapan]);

  const opsiStatus = orpc.notifikasi.status.queryOptions({ input: { endpoint } });
  const { data: status } = useQuery({
    ...opsiStatus,
    enabled: kesiapan !== null && (kesiapan !== "siap" || endpointDicek),
  });
  const simpanStatus = (s: NonNullable<typeof status>, ep: string | undefined) => {
    setEndpoint(ep);
    queryClient.setQueryData(orpc.notifikasi.status.queryKey({ input: { endpoint: ep } }), s);
  };

  const langganan = useMutation(orpc.notifikasi.langganan.mutationOptions());
  const berhenti = useMutation(orpc.notifikasi.berhenti.mutationOptions());
  const ubah = useMutation(
    orpc.notifikasi.ubahPreferensi.mutationOptions({
      onSuccess: (s) => simpanStatus(s, endpoint),
    }),
  );

  const aktifkan = useMutation({
    mutationFn: async () => {
      setGalat(null);
      const hasil = await Notification.requestPermission();
      setIzin(hasil);
      if (hasil !== "granted") return;
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlKeBytes(status!.kunciPublik!),
        }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      simpanStatus(await langganan.mutateAsync(json), json.endpoint);
    },
    onError: () => setGalat("Gagal mengaktifkan notifikasi. Coba lagi."),
  });

  const matikan = useMutation({
    mutationFn: async () => {
      const sub = await langgananIni();
      if (!sub) return;
      simpanStatus(await berhenti.mutateAsync({ endpoint: sub.endpoint }), undefined);
      await sub.unsubscribe();
    },
    onError: () => setGalat("Gagal mematikan notifikasi. Coba lagi."),
  });

  return (
    <Card>
      <CardContent className="grid gap-3">
        <h2 className="text-[15px] font-extrabold tracking-tight">Notifikasi</h2>
        {kesiapan === null || !status ? (
          <p className="text-muted-foreground text-sm">Memuat…</p>
        ) : kesiapan === "pasang_dulu" ? (
          <PetunjukPasang />
        ) : kesiapan === "tidak_didukung" ? (
          <p className="text-muted-foreground text-sm">Browser ini belum mendukung notifikasi.</p>
        ) : !status.kunciPublik ? (
          <p className="text-muted-foreground text-sm">Notifikasi belum tersedia.</p>
        ) : status.perangkatIni ? (
          <div className="flex items-center gap-2.5">
            <Bell className="text-primary size-5 shrink-0" />
            <p className="flex-1 text-sm font-semibold">Aktif di perangkat ini</p>
            <Button
              size="sm"
              variant="ghost"
              disabled={matikan.isPending}
              onClick={() => matikan.mutate()}
            >
              <BellOff />
              Matikan
            </Button>
          </div>
        ) : izin === "denied" ? (
          <p className="text-muted-foreground text-sm">
            Izin notifikasi diblokir di browser ini. Izinkan dari pengaturan situs, lalu buka
            halaman ini lagi.
          </p>
        ) : (
          <div className="grid gap-2.5">
            <p className="text-muted-foreground text-sm">
              Kabari aku saat kajian yang kuikuti libur atau ganti Pemateri, dan ingatkan 1 jam
              sebelum mulai. Paling banyak 3 notifikasi sehari.
            </p>
            <Button disabled={aktifkan.isPending} onClick={() => aktifkan.mutate()}>
              <Bell />
              Aktifkan notifikasi
            </Button>
          </div>
        )}
        {galat ? <p className="text-destructive text-sm">{galat}</p> : null}

        {status ? (
          <ul className="border-border grid gap-3 border-t pt-3">
            {JENIS.map((j) => (
              <li key={j.jenis} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{j.label}</p>
                  <p className="text-muted-foreground text-xs">{j.keterangan}</p>
                </div>
                <Saklar
                  label={j.label}
                  nyala={status.preferensi[j.jenis]}
                  disabled={ubah.isPending}
                  ubah={(nyala) => ubah.mutate({ jenis: j.jenis, nyala, endpoint })}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PetunjukPasang() {
  return (
    <div className="bg-primary-soft text-primary-ink grid gap-1.5 rounded-lg p-3 text-sm">
      <p className="font-bold">Di iPhone, pasang web ini ke homescreen dulu</p>
      <p>
        Notifikasi di iPhone hanya bisa untuk web yang sudah dipasang. Ketuk{" "}
        <Share className="inline size-4 align-text-bottom" aria-label="Bagikan" /> lalu{" "}
        <b>Tambah ke Layar Utama</b>, buka Masjid Connect dari ikonnya, lalu aktifkan notifikasi
        dari Profil.
      </p>
    </div>
  );
}

function Saklar(props: {
  label: string;
  nyala: boolean;
  disabled?: boolean;
  ubah: (nyala: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.nyala}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={() => props.ubah(!props.nyala)}
      className={cn(
        "relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-60",
        props.nyala ? "bg-primary" : "bg-muted",
      )}
    >
      <span
        className={cn(
          "bg-card shadow-soft absolute top-0.5 left-0.5 size-5 rounded-full transition-transform",
          props.nyala && "translate-x-4",
        )}
      />
    </button>
  );
}
