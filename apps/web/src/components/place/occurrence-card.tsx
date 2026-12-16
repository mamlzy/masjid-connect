import { Link } from "@tanstack/react-router";
import { AUDIENCE_LABEL, PRAYER_LABEL } from "@workspace/db/label";
import { formatTime, type TimeZone } from "@workspace/schedule";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, CalendarOff, Clock, MapPin, Radio, Repeat2 } from "lucide-react";

import { InitialsAvatar } from "@/components/initials-avatar";
import { SpeakerAvatar } from "@/components/speaker-avatar";
import {
  formatShortDate,
  speakerName,
  type PlaceLecture,
  type SpeakerSummary,
  type PlaceOccurrence,
} from "@/lib/place";

/**
 * One Occurrence of a Lecture, including cancellations and Speaker changes. Outside Place
 * Detail (e.g. My Lectures), pass `place` so the Place name shows; `children` for action buttons.
 */
export function OccurrenceCard({
  lecture,
  occurrence,
  placeZone,
  visitorZone,
  place,
  className,
  children,
}: {
  lecture: Omit<PlaceLecture, "occurrences">;
  occurrence: PlaceOccurrence;
  placeZone: TimeZone;
  visitorZone: TimeZone | null;
  place?: { id: string; name: string };
  className?: string;
  children?: React.ReactNode;
}) {
  const proposal = lecture.status === "proposed";
  const timeChanged = occurrence.exceptions.find((exception) => exception.kind === "time_changed");
  const time = `${occurrence.estimate ? "~" : ""}${formatTime(occurrence.startTime, placeZone, visitorZone)}`;
  const label =
    lecture.timing.kind === "after_prayer" && !timeChanged
      ? `Ba'da ${PRAYER_LABEL[lecture.timing.prayer]} · ${time}`
      : time;

  return (
    <article
      className={cn(
        "bg-card grid gap-1.5 rounded-xl border p-3",
        proposal ? "border-dashed bg-transparent" : "shadow-soft",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "text-primary-ink text-xs font-extrabold tracking-wide uppercase",
            proposal && "text-muted-foreground",
            occurrence.cancelled && "line-through opacity-55",
          )}
        >
          {label}
        </span>
        {proposal ? (
          <Badge variant="proposed">Belum terverifikasi</Badge>
        ) : (
          <Badge variant="verified">
            <BadgeCheck />
            Terverifikasi
          </Badge>
        )}
      </div>

      <h4
        className={cn(
          "text-[15px] leading-snug font-extrabold",
          proposal && "text-muted-foreground",
          occurrence.cancelled && "line-through opacity-55",
        )}
      >
        <Link to="/kajian/$id" params={{ id: lecture.id }} className="hover:underline">
          {lecture.title}
        </Link>
      </h4>
      {lecture.topic ? (
        <p className="text-muted-foreground -mt-1 text-xs">{lecture.topic}</p>
      ) : null}

      <SpeakerRow
        speakers={occurrence.speakers}
        original={occurrence.originalSpeakers}
        dimmed={occurrence.cancelled}
      />
      {place ? (
        <Link
          to="/tempat/$id"
          params={{ id: place.id }}
          className="text-muted-foreground flex items-center gap-1 text-xs font-semibold hover:underline"
        >
          <MapPin className="size-3.5 shrink-0" />
          {place.name}
        </Link>
      ) : null}

      {lecture.audience !== "general" || lecture.livestreamUrl ? (
        <div className="flex flex-wrap gap-1.5">
          {lecture.audience !== "general" ? (
            <Badge>{AUDIENCE_LABEL[lecture.audience]}</Badge>
          ) : null}
          {lecture.livestreamUrl ? (
            <a
              href={lecture.livestreamUrl}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({
                variant: "soft",
                size: "sm",
                className: "h-6 rounded-full px-2.5",
              })}
            >
              <Radio />
              Ada live
            </a>
          ) : null}
        </div>
      ) : null}

      {occurrence.cancelled ? (
        <Notice kind="cancelled" status={exceptionStatus(occurrence, "cancelled")}>
          <CalendarOff />
          Libur {formatShortDate(occurrence.date)}
        </Notice>
      ) : null}
      {occurrence.originalSpeakers ? (
        <Notice kind="changed" status={exceptionStatus(occurrence, "speaker_changed")}>
          <Repeat2 />
          Ganti Pemateri
        </Notice>
      ) : null}
      {timeChanged ? (
        <Notice kind="changed" status={timeChanged.status}>
          <Clock />
          Jam berubah
          {lecture.timing.kind === "fixed" ? ` dari ${lecture.timing.time}` : ""}
        </Notice>
      ) : null}

      {lecture.notes ? <p className="text-muted-foreground text-xs">{lecture.notes}</p> : null}
      {children}
    </article>
  );
}

function exceptionStatus(
  occurrence: PlaceOccurrence,
  kind: PlaceOccurrence["exceptions"][number]["kind"],
) {
  // The last applicable Exception decides the label.
  return (
    occurrence.exceptions.findLast((exception) => exception.kind === kind)?.status ?? "verified"
  );
}

function Notice({
  kind,
  status,
  children,
}: {
  kind: "cancelled" | "changed";
  status: "proposed" | "verified";
  children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-xs font-semibold [&>svg]:size-3.5 [&>svg]:shrink-0",
        kind === "cancelled" ? "bg-destructive/10 text-destructive" : "bg-gold-soft text-gold",
      )}
    >
      {children}
      {status === "proposed" ? (
        <span className="font-medium opacity-80">· info jamaah, belum terverifikasi</span>
      ) : null}
    </p>
  );
}

const nameList = (list: SpeakerSummary[]) => list.map(speakerName).join(", ");

/**
 * Avatar and name of the effective Speakers; the original ones are struck through when the
 * Occurrence has a Speaker change.
 */
export function SpeakerRow({
  speakers,
  original,
  dimmed,
}: {
  speakers: SpeakerSummary[];
  original: SpeakerSummary[] | null;
  dimmed: boolean;
}) {
  if (!speakers.length && !original?.length) return null;
  return (
    <div className={cn("flex items-center gap-2", dimmed && "opacity-55")}>
      {speakers.length === 1 ? (
        <SpeakerAvatar gender={speakers[0]!.gender} />
      ) : (
        // Several Speakers: stacked initials avatars, because space is tight.
        <span className="flex -space-x-1">
          {speakers.slice(0, 3).map((speaker) => (
            <InitialsAvatar
              key={speaker.id}
              name={speaker.name}
              className="ring-card size-7 text-[10px] ring-2"
            />
          ))}
        </span>
      )}
      <span className="text-xs">
        {original ? (
          <>
            <s className="text-muted-foreground">{nameList(original)}</s>{" "}
            <b className="font-bold">{nameList(speakers) || "Tanpa Pemateri"}</b>
          </>
        ) : (
          <span className="font-semibold">{nameList(speakers)}</span>
        )}
      </span>
    </div>
  );
}
