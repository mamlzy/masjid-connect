import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CITIES } from "@workspace/db/cities";
import { THEME_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { LogOut, Monitor, Moon, ShieldCheck, Sun } from "lucide-react";
import { useState, type ReactNode } from "react";

import { AttendanceHistory } from "@/components/attendance-history";
import { ContributionSummary } from "@/components/badges/badges";
import { InitialsAvatar } from "@/components/initials-avatar";
import { NotificationSettings } from "@/components/notifications/notification-settings";
import { authClient, signInWithGoogle } from "@/lib/auth-client";
import { clearUserData } from "@/lib/offline-store";
import { orpc } from "@/lib/orpc";
import { saveTheme, type MyProfile, type Theme } from "@/lib/theme";

export const Route = createFileRoute("/profil")({
  // ?gagal=1 is where better-auth sends us back when Google login fails.
  validateSearch: (search: Record<string, unknown>): { gagal?: true } =>
    search.gagal ? { gagal: true } : {},
  component: Profile,
});

const myOccurrences = orpc.profile.me.queryOptions();

function Profile() {
  const { data: me, isPending } = useQuery(myOccurrences);

  return (
    <main className="mx-auto max-w-lg px-4 pt-6">
      <h1 className="text-2xl font-extrabold tracking-tight">Profil</h1>
      <div className="mt-5 grid gap-4">
        {isPending ? (
          <p className="text-muted-foreground">Memuat…</p>
        ) : me ? (
          <UserProfile me={me} />
        ) : (
          <SignIn />
        )}
      </div>
    </main>
  );
}

function SignIn() {
  const { gagal: failed } = Route.useSearch();
  const [busy, setBusy] = useState(false);

  return (
    <Card>
      <CardContent className="grid gap-3">
        <p className="font-bold">Masuk untuk mengusulkan kajian dan mengikuti Pemateri.</p>
        {failed ? <p className="text-destructive text-sm">Gagal masuk. Coba lagi.</p> : null}
        <Button
          size="lg"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signInWithGoogle().finally(() => setBusy(false));
          }}
        >
          Masuk dengan Google
        </Button>
        <p className="text-muted-foreground text-xs">
          Foto Google-mu tidak pernah ditampilkan. Nama tampilan bisa diubah.
        </p>
      </CardContent>
    </Card>
  );
}

function UserProfile({ me }: { me: MyProfile }) {
  const queryClient = useQueryClient();
  const update = useMutation(
    orpc.profile.update.mutationOptions({
      onSuccess: (profile) => queryClient.setQueryData(myOccurrences.queryKey, profile),
    }),
  );
  const signOut = useMutation({
    mutationFn: () => authClient.signOut(),
    onSuccess: async () => {
      // Offline My Lectures data belongs to this User only.
      await clearUserData(null);
      saveTheme(null);
      queryClient.setQueryData(myOccurrences.queryKey, null);
      await queryClient.invalidateQueries();
    },
  });

  return (
    <>
      <Card>
        <CardContent className="flex items-center gap-3">
          <InitialsAvatar name={me.displayName} className="size-14 text-lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-extrabold">{me.displayName}</p>
            <p className="text-muted-foreground truncate text-sm">{me.email}</p>
          </div>
          {me.role === "admin" ? <Badge className="ml-auto">Admin</Badge> : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-5">
          <DisplayName
            key={me.displayName}
            start={me.displayName}
            saving={update.isPending}
            save={(displayName) => update.mutate({ displayName })}
          />
          <ThemePicker theme={me.theme} select={(theme) => update.mutate({ theme })} />
          <label className="grid gap-1.5">
            <span className="text-sm font-bold">Kota pilihan</span>
            <select
              className="border-border bg-card h-10 rounded-lg border px-3"
              value={me.city ?? ""}
              onChange={(e) =>
                update.mutate({
                  city: CITIES.find((city) => city.id === e.target.value)?.id ?? null,
                })
              }
            >
              <option value="">Belum dipilih</option>
              {CITIES.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name}
                </option>
              ))}
            </select>
          </label>
          {update.isError ? <p className="text-destructive text-sm">Gagal menyimpan.</p> : null}
        </CardContent>
      </Card>

      <NotificationSettings />

      {me.role === "admin" ? (
        <Link to="/admin" className={buttonVariants({ variant: "soft" })}>
          <ShieldCheck />
          Buka Panel Admin
        </Link>
      ) : null}

      <ContributionSummary />

      <AttendanceHistory />

      <Button variant="destructive" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        <LogOut />
        Keluar
      </Button>
    </>
  );
}

function DisplayName(props: { start: string; saving: boolean; save: (v: string) => void }) {
  const [name, setName] = useState(props.start);
  const clean = name.trim();
  const changed = clean !== props.start && clean.length > 0 && clean.length <= 40;

  return (
    <form
      className="grid gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) props.save(clean);
      }}
    >
      <label htmlFor="display-name" className="text-sm font-bold">
        Nama tampilan
      </label>
      <div className="flex gap-2">
        <input
          id="display-name"
          className="border-border bg-card h-10 min-w-0 flex-1 rounded-lg border px-3"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" variant="soft" disabled={!changed || props.saving}>
          Simpan
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">Tampil di kontribusimu.</p>
    </form>
  );
}

const THEME_CHOICES = [
  { theme: "light", label: THEME_LABEL.light, icon: <Sun /> },
  { theme: "dark", label: THEME_LABEL.dark, icon: <Moon /> },
  { theme: "system", label: THEME_LABEL.system, icon: <Monitor /> },
] as const satisfies { theme: Theme; label: string; icon: ReactNode }[];

function ThemePicker({ theme, select }: { theme: Theme; select: (t: Theme) => void }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-bold">Tema</legend>
      <div className="grid grid-cols-3 gap-2">
        {THEME_CHOICES.map((choice) => (
          <Button
            key={choice.theme}
            variant={choice.theme === theme ? "soft" : "outline"}
            aria-pressed={choice.theme === theme}
            onClick={() => select(choice.theme)}
          >
            {choice.icon}
            {choice.label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
