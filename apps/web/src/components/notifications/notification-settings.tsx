import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NotificationKind } from "@workspace/db/notifications";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { cn } from "@workspace/ui/lib/utils";
import { Bell, BellOff, Share } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { orpc } from "@/lib/orpc";
import { thisPushReadiness } from "@/lib/push-readiness";

const KINDS: { kind: NotificationKind; label: string; description: string }[] = [
  {
    kind: "exception",
    label: "Perubahan",
    description: "Sesi yang kamu ikuti libur, ganti Pemateri, atau ganti jam",
  },
  {
    kind: "schedule_change",
    label: "Jadwal berubah atau berhenti",
    description: "Untuk seterusnya, pada kajian dari Tempat atau Pemateri yang kamu ikuti",
  },
  { kind: "reminder", label: "Pengingat", description: "1 jam sebelum Sesi yang kamu ikuti" },
  {
    kind: "verified",
    label: "Usulanmu Terverifikasi",
    description: "Saat usulanmu dibenarkan",
  },
  { kind: "new_lecture", label: "Kajian baru", description: "Dari Pemateri yang kamu ikuti" },
];

const withoutSubscription = () => () => {};

/** This device's push subscription (null = none yet), once the service worker is ready. */
async function thisSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const b64 = (text + "=".repeat((4 - (text.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/**
 * Notifications card on Profile: permission is asked here (with context), subscription per
 * device, and on/off per kind. On an iPhone that hasn't installed the web app, shows how to
 * add it to the home screen.
 */
export function NotificationSettings() {
  const queryClient = useQueryClient();
  // Known only on the client; SSR and hydration render the "loading" state.
  const readiness = useSyncExternalStore(withoutSubscription, thisPushReadiness, () => null);
  const [endpoint, setEndpoint] = useState<string | undefined>();
  const [checkedEndpoint, setCheckedEndpoint] = useState(false);
  const [newPermission, setPermission] = useState<NotificationPermission | null>(null);
  const permission = newPermission ?? (readiness === "ready" ? Notification.permission : null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (readiness !== "ready") return;
    void thisSubscription()
      .then((s) => setEndpoint(s?.endpoint))
      .catch(() => undefined)
      .finally(() => setCheckedEndpoint(true));
  }, [readiness]);

  const statusOptions = orpc.notification.status.queryOptions({ input: { endpoint } });
  const { data: status } = useQuery({
    ...statusOptions,
    enabled: readiness !== null && (readiness !== "ready" || checkedEndpoint),
  });
  const saveStatus = (s: NonNullable<typeof status>, ep: string | undefined) => {
    setEndpoint(ep);
    queryClient.setQueryData(orpc.notification.status.queryKey({ input: { endpoint: ep } }), s);
  };

  const subscribe = useMutation(orpc.notification.subscribe.mutationOptions());
  const unsubscribe = useMutation(orpc.notification.unsubscribe.mutationOptions());
  const update = useMutation(
    orpc.notification.updatePreferences.mutationOptions({
      onSuccess: (s) => saveStatus(s, endpoint),
    }),
  );

  const enable = useMutation({
    mutationFn: async () => {
      setError(null);
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") return;
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(status!.publicKey!),
        }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      saveStatus(await subscribe.mutateAsync(json), json.endpoint);
    },
    onError: () => setError("Gagal mengaktifkan notifikasi. Coba lagi."),
  });

  const disable = useMutation({
    mutationFn: async () => {
      const sub = await thisSubscription();
      if (!sub) return;
      saveStatus(await unsubscribe.mutateAsync({ endpoint: sub.endpoint }), undefined);
      await sub.unsubscribe();
    },
    onError: () => setError("Gagal mematikan notifikasi. Coba lagi."),
  });

  return (
    <Card>
      <CardContent className="grid gap-3">
        <h2 className="text-[15px] font-extrabold tracking-tight">Notifikasi</h2>
        {readiness === null || !status ? (
          <p className="text-muted-foreground text-sm">Memuat…</p>
        ) : readiness === "install_first" ? (
          <InstallHint />
        ) : readiness === "unsupported" ? (
          <p className="text-muted-foreground text-sm">Browser ini belum mendukung notifikasi.</p>
        ) : !status.publicKey ? (
          <p className="text-muted-foreground text-sm">Notifikasi belum tersedia.</p>
        ) : status.thisDevice ? (
          <div className="flex items-center gap-2.5">
            <Bell className="text-primary size-5 shrink-0" />
            <p className="flex-1 text-sm font-semibold">Aktif di perangkat ini</p>
            <Button
              size="sm"
              variant="ghost"
              disabled={disable.isPending}
              onClick={() => disable.mutate()}
            >
              <BellOff />
              Matikan
            </Button>
          </div>
        ) : permission === "denied" ? (
          <p className="text-muted-foreground text-sm">
            Izin notifikasi diblokir di browser ini. Izinkan dari pengaturan situs, lalu buka
            halaman ini lagi.
          </p>
        ) : (
          <div className="grid gap-2.5">
            <p className="text-muted-foreground text-sm">
              Kabari aku saat kajian yang kuikuti libur, ganti Pemateri, atau berubah jadwal, dan
              ingatkan 1 jam sebelum mulai. Paling banyak 3 notifikasi sehari.
            </p>
            <Button disabled={enable.isPending} onClick={() => enable.mutate()}>
              <Bell />
              Aktifkan notifikasi
            </Button>
          </div>
        )}
        {error ? <p className="text-destructive text-sm">{error}</p> : null}

        {status ? (
          <ul className="border-border grid gap-3 border-t pt-3">
            {KINDS.map((kind) => (
              <li key={kind.kind} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{kind.label}</p>
                  <p className="text-muted-foreground text-xs">{kind.description}</p>
                </div>
                <Switch
                  label={kind.label}
                  on={status.preferences[kind.kind]}
                  disabled={update.isPending}
                  update={(on) => update.mutate({ kind: kind.kind, on, endpoint })}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

function InstallHint() {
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

function Switch(props: {
  label: string;
  on: boolean;
  disabled?: boolean;
  update: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={() => props.update(!props.on)}
      className={cn(
        "relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-60",
        props.on ? "bg-primary" : "bg-muted",
      )}
    >
      <span
        className={cn(
          "bg-card shadow-soft absolute top-0.5 left-0.5 size-5 rounded-full transition-transform",
          props.on && "translate-x-4",
        )}
      />
    </button>
  );
}
