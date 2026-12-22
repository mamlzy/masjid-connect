import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  notFound,
  useHydrated,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import {
  BadgeCheck,
  CalendarClock,
  ChevronLeft,
  MapPin,
  Navigation,
  PencilLine,
} from "lucide-react";
import { useState } from "react";

import { DiscontinueButton } from "@/components/admin/discontinue-button";
import {
  ConfirmationButtons,
  useConfirmationSummary,
} from "@/components/confirmation/confirm-buttons";
import { EditProposalNote, useEditProposal } from "@/components/edit-proposal/edit-proposal-notes";
import { OccurrenceException } from "@/components/exception/occurrence-exceptions";
import { OccurrenceCard } from "@/components/place/occurrence-card";
import { OccurrenceActions } from "@/components/share/occurrence-actions";
import { ShareButton } from "@/components/share/share-button";
import { SpeakerAvatar } from "@/components/speaker-avatar";
import { canRepeat, downloadRecurringIcs } from "@/lib/calendar";
import { orpc, type Outputs } from "@/lib/orpc";
import { directionsLink, speakerName } from "@/lib/place";
import { metaOg, occurrenceDate, pageUrl } from "@/lib/share";
import { useVisitorZone } from "@/lib/use-location";

type LecturePage = Outputs["share"]["lecture"];

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Set by the proposal form when it lands on the new Lecture's page. */
    justProposed?: boolean;
  }
}

const isNotFound = (e: unknown) => (e as { code?: string } | null)?.code === "NOT_FOUND";

const lectureQuery = (id: string) =>
  orpc.share.lecture.queryOptions({
    input: { id },
    // A Lecture that is gone (Rejected, Discontinued, Withdrawn) stays gone.
    retry: (failures, e) => !isNotFound(e) && failures < 3,
  });

/** Page for one Lecture: the target of shared links, with Open Graph meta. */
export const Route = createFileRoute("/kajian/$id")({
  loader: async ({ context, params }) => {
    try {
      const [data] = await Promise.all([
        context.queryClient.ensureQueryData(lectureQuery(params.id)),
        context.queryClient.prefetchQuery(
          orpc.editProposal.list.queryOptions({ input: { lectureId: params.id } }),
        ),
        context.queryClient.prefetchQuery(
          orpc.confirmation.view.queryOptions({ input: { kind: "lecture", ids: [params.id] } }),
        ),
      ]);
      return { og: data.og };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: ({ loaderData, params }) => ({
    meta: loaderData ? metaOg("lecture", params.id, loaderData.og) : [{ title: "Masjid Connect" }],
  }),
  component: () => {
    const { id } = Route.useParams();
    return <LecturePageContent key={id} id={id} />;
  },
  notFoundComponent: LectureNotFound,
});

function LecturePageContent({ id }: { id: string }) {
  const { data, error } = useQuery(lectureQuery(id));
  const [rejected, setRejected] = useState(false);
  if (rejected && data) return <LectureRejected place={data.place} />;
  // Someone else's Confirmation or an Admin removed it while the page was open or cached.
  if (isNotFound(error)) return <LectureNotFound />;
  return data ? <LectureContent data={data} onRejected={() => setRejected(true)} /> : null;
}

function LectureNotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-2xl font-extrabold">Kajian tidak ditemukan</h1>
      <Link to="/peta" className={cn(buttonVariants({ variant: "soft" }), "mt-4")}>
        Buka Peta
      </Link>
    </main>
  );
}

/** Shown to the User whose Confirmation made this Lecture Rejected; it has no page anymore. */
function LectureRejected({ place }: { place: LecturePage["place"] }) {
  return (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-2xl font-extrabold">Kajian ini Ditolak</h1>
      <p role="alert" className="text-muted-foreground mt-2 text-sm">
        Terima kasih atas Konfirmasimu. Cukup banyak jamaah menilai info ini tidak sesuai, jadi
        kajian ini tidak ditampilkan lagi.
      </p>
      <Link
        to="/tempat/$id"
        params={{ id: place.id }}
        className={cn(buttonVariants({ variant: "soft" }), "mt-4")}
      >
        Lihat jadwal {place.name}
      </Link>
    </main>
  );
}

function LectureContent({ data, onRejected }: { data: LecturePage; onRejected: () => void }) {
  const { lecture, place, today, og } = data;
  const visitorZone = useVisitorZone();
  const proposal = lecture.status === "proposed";
  const route = directionsLink(place.location);
  const upcoming = lecture.occurrences.find((occurrence) => occurrence.date >= today);
  const editProposal = useEditProposal({ lectureId: lecture.id });

  return (
    <main className="mx-auto max-w-lg">
      <header className="bg-primary text-primary-foreground relative rounded-b-3xl px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-5">
        <Link
          to="/tempat/$id"
          params={{ id: place.id }}
          aria-label={`Kembali ke ${place.name}`}
          className="mb-3 grid size-9 place-items-center rounded-full bg-white/15"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <p className="text-sm font-bold opacity-85">{og.card.label}</p>
        <h1 className="mt-0.5 text-[22px] leading-tight font-extrabold tracking-tight">
          {lecture.title}
        </h1>
        {lecture.topic ? <p className="mt-0.5 text-sm opacity-85">{lecture.topic}</p> : null}
        <p className="mt-2 flex items-center gap-1.5 text-sm font-bold">
          <CalendarClock className="size-4 shrink-0" />
          {og.card.lines[0]}
        </p>
      </header>

      <div className="px-4 pt-4 pb-6">
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {proposal ? (
            <Badge variant="proposed">Belum terverifikasi</Badge>
          ) : (
            <Badge variant="verified">
              <BadgeCheck />
              Terverifikasi
            </Badge>
          )}
        </div>

        {proposal ? (
          <LectureConfirmation
            id={lecture.id}
            revision={lecture.revision}
            placeId={place.id}
            onRejected={onRejected}
          />
        ) : null}
        <EditProposalNote list={editProposal} className="mb-3" />

        {lecture.speakers.length ? (
          <ul className="mb-3 grid gap-2">
            {lecture.speakers.map((speaker) => (
              <li key={speaker.id} className="flex items-center gap-2 text-sm font-bold">
                <SpeakerAvatar gender={speaker.gender} />
                {speakerName(speaker)}
              </li>
            ))}
          </ul>
        ) : null}

        <Link
          to="/tempat/$id"
          params={{ id: place.id }}
          className="bg-card shadow-soft flex items-start gap-2 rounded-xl border p-3"
        >
          <MapPin className="text-primary mt-0.5 size-4 shrink-0" />
          <span className="grid text-sm">
            <b className="font-extrabold">{place.name}</b>
            <span className="text-muted-foreground text-xs">
              {[PLACE_KIND_LABEL[place.kind], place.address].filter(Boolean).join(" · ")}
            </span>
          </span>
        </Link>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <ShareButton
            shareContent={() => ({
              title: og.title,
              text: [`*${lecture.title}*`, og.card.subtitle, og.card.lines[0], place.name]
                .filter(Boolean)
                .join("\n"),
              url: pageUrl(`/kajian/${lecture.id}`),
            })}
          />
          <a
            href={route.googleMaps}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "soft" })}
          >
            <Navigation />
            Rute
          </a>
          {canRepeat(lecture) ? (
            <button
              type="button"
              className={cn(buttonVariants({ variant: "outline" }), "col-span-2")}
              onClick={() => downloadRecurringIcs(lecture, place, today)}
            >
              <CalendarClock />
              Tambah ke kalender (berulang)
            </button>
          ) : null}
          {proposal ? null : (
            <Link
              to="/kajian/$id/edit"
              params={{ id: lecture.id }}
              className={cn(buttonVariants({ variant: "ghost" }), "col-span-2")}
            >
              <PencilLine />
              Usulkan perubahan jadwal
            </Link>
          )}
        </div>

        <AdminActions lectureId={lecture.id} placeId={place.id} />

        <h2 className="mt-5 mb-2.5 text-[15px] font-extrabold tracking-tight">
          {lecture.kind === "one_off" ? "Sesi" : "Sesi mendatang"}
        </h2>
        <div className="grid gap-2">
          {lecture.occurrences.map((occurrence) => (
            <section
              key={occurrence.date}
              aria-label={occurrenceDate(occurrence)}
              className="grid gap-1"
            >
              <h3
                className={cn(
                  "text-muted-foreground text-xs font-bold",
                  occurrence === upcoming && "text-primary-ink",
                )}
              >
                {occurrenceDate(occurrence)}
                {occurrence.date === today ? " · hari ini" : ""}
              </h3>
              <OccurrenceCard
                lecture={lecture}
                occurrence={occurrence}
                placeZone={place.timeZone}
                visitorZone={visitorZone}
              >
                {occurrence.date >= today ? (
                  <OccurrenceActions
                    lecture={lecture}
                    occurrence={occurrence}
                    place={place}
                    today={today}
                  />
                ) : null}
                <OccurrenceException lectureId={lecture.id} occurrence={occurrence} today={today} />
              </OccurrenceCard>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

/** Proposed Lecture: its proposer sees it is waiting, everyone else can confirm it. */
function LectureConfirmation({
  id,
  revision,
  placeId,
  onRejected,
}: {
  id: string;
  revision: number;
  placeId: string;
  onRejected: () => void;
}) {
  const navigate = useNavigate();
  const summary = useConfirmationSummary("lecture", [id]).get(id);
  // History state is unknown on the server, so wait for hydration after a reload.
  const hydrated = useHydrated();
  const justProposed = useLocation({ select: (location) => location.state.justProposed });
  return (
    <div className="mb-3 grid gap-3">
      {hydrated && justProposed ? (
        <output className="bg-primary-soft grid rounded-xl p-3 text-sm">
          <b className="font-extrabold">Usulanmu terkirim</b>
          Bagikan ke jamaah lain supaya lebih cepat dikonfirmasi.
        </output>
      ) : null}
      {summary ? (
        <ConfirmationButtons
          target={{ kind: "lecture", revision }}
          summary={summary}
          className="border-t-0 pt-0"
          onRejected={onRejected}
          // A Withdrawn Lecture has no page anymore.
          onWithdrawn={() =>
            navigate({ to: "/tempat/$id", params: { id: placeId }, replace: true })
          }
        />
      ) : null}
    </div>
  );
}

/** Admin only: mark this Lecture Discontinued straight from its page. */
function AdminActions({ lectureId, placeId }: { lectureId: string; placeId: string }) {
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const navigate = useNavigate();
  if (me?.role !== "admin") return null;
  return (
    <div className="border-border mt-3 grid gap-2 rounded-xl border border-dashed p-3">
      <p className="text-muted-foreground text-xs font-bold tracking-wide uppercase">Admin</p>
      <DiscontinueButton
        lectureId={lectureId}
        className="justify-self-start"
        // A Discontinued Lecture has no page anymore.
        afterDiscontinue={() => void navigate({ to: "/tempat/$id", params: { id: placeId } })}
      />
    </div>
  );
}
