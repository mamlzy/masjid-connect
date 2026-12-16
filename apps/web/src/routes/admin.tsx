import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";

import { ADMIN_SECTIONS, type AdminSectionId } from "@/components/admin/section";
import { Ornament } from "@/components/ornamen";
import { signInWithGoogle } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";

interface AdminSearch {
  bagian?: AdminSectionId;
  /** Proposal kind open in the queue section. */
  jenis?: string;
}

/**
 * Admin panel. This page only hides its content from non-Admins; access is enforced on
 * the server by every `adminOnly` procedure.
 */
export const Route = createFileRoute("/admin")({
  validateSearch: (search: Record<string, unknown>): AdminSearch => ({
    bagian: ADMIN_SECTIONS.find((section) => section.id === search.bagian)?.id,
    jenis: typeof search.jenis === "string" ? search.jenis : undefined,
  }),
  head: () => ({ meta: [{ title: "Panel Admin · Masjid Connect" }] }),
  component: AdminPage,
});

function AdminPage() {
  const { data: me, isPending } = useQuery(orpc.profile.me.queryOptions());

  if (isPending) return null;
  if (!me) {
    return (
      <Gate title="Masuk dulu" text="Panel Admin hanya untuk Admin yang sudah masuk.">
        <Button onClick={() => void signInWithGoogle("/admin")}>Masuk dengan Google</Button>
      </Gate>
    );
  }
  if (me.role !== "admin") {
    return (
      <Gate title="Khusus Admin" text="Akunmu tidak punya akses ke panel ini.">
        <Link to="/" className={buttonVariants({ variant: "soft" })}>
          Kembali ke Beranda
        </Link>
      </Gate>
    );
  }
  return <Panel />;
}

function Panel() {
  const { bagian: sectionId } = Route.useSearch();
  const activeSection =
    ADMIN_SECTIONS.find((section) => section.id === sectionId) ?? ADMIN_SECTIONS[0];
  const badge = useSectionBadge();

  return (
    <main className="mx-auto max-w-5xl">
      <header className="bg-primary text-primary-foreground relative overflow-hidden px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 md:mt-4 md:rounded-2xl md:px-6">
        <Ornament />
        <p className="relative text-xs font-bold tracking-wide uppercase opacity-80">
          Masjid Connect
        </p>
        <h1 className="relative text-2xl font-extrabold tracking-tight">Panel Admin</h1>
      </header>

      <div className="md:grid md:grid-cols-[220px_1fr] md:gap-6 md:pt-6">
        <nav
          aria-label="Bagian panel Admin"
          className="bg-background/95 sticky top-0 z-10 border-b backdrop-blur md:static md:self-start md:border-0 md:bg-transparent"
        >
          <ul className="flex gap-1 overflow-x-auto px-4 py-2 md:grid md:px-0 md:py-0">
            {ADMIN_SECTIONS.map((section) => {
              const active = section.id === activeSection.id;
              const count = badge[section.id];
              return (
                <li key={section.id} className="shrink-0">
                  <Link
                    to="/admin"
                    search={{ bagian: section.id }}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-bold whitespace-nowrap transition-colors",
                      active
                        ? "bg-primary-soft text-primary-ink"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    <section.icon className="size-4" />
                    {section.label}
                    {count ? (
                      <span className="bg-primary text-primary-foreground ml-auto min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums">
                        {count}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <section className="px-4 pt-5 pb-8 md:px-0 md:pt-0" aria-labelledby="section-title">
          <h2 id="section-title" className="text-xl font-extrabold tracking-tight">
            {activeSection.label}
          </h2>
          <p className="text-muted-foreground mb-4 text-sm">{activeSection.description}</p>
          <activeSection.Content />
        </section>
      </div>
    </main>
  );
}

/** Counts in the navigation: pending Proposals and On Hold accounts not yet reviewed. */
function useSectionBadge(): Partial<Record<AdminSectionId, number>> {
  const queue = useQuery(orpc.admin.queue.summary.queryOptions());
  const onHold = useQuery(orpc.admin.onHold.list.queryOptions());
  const report = useQuery(orpc.admin.report.list.queryOptions());
  const speakerPhoto = useQuery(orpc.admin.speakerPhoto.list.queryOptions());
  return {
    antrean: queue.data?.reduce((n, r) => n + r.count, 0),
    laporan: report.data?.length,
    "foto-pemateri": speakerPhoto.data?.length,
    ditahan: onHold.data?.filter((account) => !account.upheld).length,
  };
}

function Gate({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <main className="mx-auto grid max-w-lg justify-items-center gap-3 px-4 pt-20 text-center">
      <ShieldAlert className="text-muted-foreground size-10" />
      <h1 className="text-2xl font-extrabold">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      {children}
    </main>
  );
}
