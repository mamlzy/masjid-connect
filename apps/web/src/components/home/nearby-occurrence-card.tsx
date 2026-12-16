import { Link } from "@tanstack/react-router";
import { AUDIENCE_LABEL, PRAYER_LABEL } from "@workspace/db/label";
import { formatTime, type TimeZone } from "@workspace/schedule";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, Navigation, Radio } from "lucide-react";

import { SpeakerRow } from "@/components/place/occurrence-card";
import { OccurrenceActions } from "@/components/share/occurrence-actions";
import { SpeakerAvatar } from "@/components/speaker-avatar";
import type { Outputs } from "@/lib/orpc";
import { formatDistance, directionsLink, speakerName } from "@/lib/place";

export type NearbyResult = Outputs["occurrence"]["nearby"];
export type NearbyOccurrence = NearbyResult["occurrences"][number];

/** The Lecture or its Place is still Proposed: shown dimmed. */
const stillProposed = (occurrence: NearbyOccurrence) =>
  occurrence.lecture.status === "proposed" || occurrence.place.status === "proposed";

const timeChanged = (occurrence: NearbyOccurrence) =>
  occurrence.occurrence.exceptions.some((exception) => exception.kind === "time_changed");
const afterPrayer = (occurrence: NearbyOccurrence) =>
  occurrence.lecture.timing.kind === "after_prayer" && !timeChanged(occurrence)
    ? occurrence.lecture.timing.prayer
    : null;

/** "BA'DA MAGHRIB · ~18:15 WIB" or "19:30 WITA (18:30 WIB)". */
function timeLabel(occurrence: NearbyOccurrence, visitorZone: TimeZone | null) {
  const time = `${occurrence.occurrence.estimate ? "~" : ""}${formatTime(occurrence.occurrence.startTime, occurrence.place.timeZone, visitorZone)}`;
  const prayer = afterPrayer(occurrence);
  return prayer ? `Ba'da ${PRAYER_LABEL[prayer]} · ${time}` : time;
}

function StatusBadge({ proposal }: { proposal: boolean }) {
  return proposal ? (
    <Badge variant="proposed">Belum terverifikasi</Badge>
  ) : (
    <Badge variant="verified">
      <BadgeCheck />
      Terverifikasi
    </Badge>
  );
}

/** The big "Sebentar lagi di dekatmu" card. */
export function OccurrenceHighlight({
  item,
  visitorZone,
}: {
  item: NearbyOccurrence;
  visitorZone: TimeZone | null;
}) {
  const { lecture, occurrence, place } = item;
  const proposal = stillProposed(item);
  const speakers = occurrence.speakers;
  return (
    <article
      className={cn(
        "bg-card mx-4 rounded-xl border p-4",
        proposal ? "border-dashed bg-transparent" : "shadow-soft",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "text-primary-ink text-[12.5px] font-extrabold uppercase",
            proposal && "text-muted-foreground",
          )}
        >
          {timeLabel(item, visitorZone)}
        </span>
        <StatusBadge proposal={proposal} />
      </div>
      <h3
        className={cn(
          "mt-1.5 mb-2.5 text-lg leading-snug font-extrabold tracking-tight",
          proposal && "text-muted-foreground",
        )}
      >
        <Link to="/tempat/$id" params={{ id: place.id }} className="hover:underline">
          {lecture.title}
        </Link>
      </h3>
      <div className="flex items-center gap-2">
        {speakers.length ? <SpeakerAvatar gender={speakers[0]!.gender} /> : null}
        <div className="min-w-0">
          {speakers.length ? (
            <b className="block text-[13px]">
              {occurrence.originalSpeakers ? (
                <s className="text-muted-foreground mr-1 font-medium">
                  {occurrence.originalSpeakers.map(speakerName).join(", ")}
                </s>
              ) : null}
              {speakers.map(speakerName).join(", ")}
            </b>
          ) : null}
          <span className="text-muted-foreground block text-xs">
            {place.name} · {formatDistance(item.distanceMeters)}
          </span>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {lecture.livestreamUrl ? (
          <a
            href={lecture.livestreamUrl}
            target="_blank"
            rel="noreferrer"
            className="bg-primary-soft text-primary-ink inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold [&>svg]:size-3.5"
          >
            <Radio />
            Ada live
          </a>
        ) : null}
        <Badge variant="outline">{AUDIENCE_LABEL[lecture.audience]}</Badge>
      </div>
      <div className="mt-3.5">
        <OccurrenceActions
          lecture={lecture}
          occurrence={occurrence}
          place={place}
          rowClass="grid grid-cols-[1.3fr_1fr_1fr] gap-2"
          buttonClass="h-9 px-3 text-[12.5px]"
          before={
            <a
              href={directionsLink(place.location).googleMaps}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ className: "h-9 px-3 text-[12.5px]" })}
            >
              <Navigation />
              Rute
            </a>
          }
        />
      </div>
    </article>
  );
}

/** One row in the "Hari ini di sekitarmu" list. */
export function NearbyOccurrenceCard({
  item,
  inProgress,
}: {
  item: NearbyOccurrence;
  inProgress: boolean;
}) {
  const { lecture, occurrence, place } = item;
  const proposal = stillProposed(item);
  const prayer = afterPrayer(item);
  return (
    <Link to="/tempat/$id" params={{ id: place.id }} className="block rounded-xl">
      <article
        className={cn(
          "bg-card grid grid-cols-[54px_1fr] gap-2.5 rounded-xl border p-3",
          proposal ? "border-dashed bg-transparent" : "shadow-soft",
        )}
      >
        <div
          className={cn(
            "bg-primary-soft text-primary-ink self-start rounded-lg py-2 text-center text-[13px] font-extrabold",
            proposal && "bg-secondary text-muted-foreground",
            occurrence.cancelled && "line-through opacity-55",
          )}
        >
          {occurrence.estimate ? "~" : ""}
          {occurrence.startTime}
          <small className="block text-[9.5px] font-semibold opacity-80">
            {prayer ? `ba'da ${PRAYER_LABEL[prayer]}` : place.timeZone}
          </small>
        </div>
        <div className="min-w-0">
          <h4
            className={cn(
              "mb-1 text-[13.5px] leading-snug font-bold",
              proposal && "text-muted-foreground",
              occurrence.cancelled && "line-through opacity-55",
            )}
          >
            {lecture.title}
          </h4>
          <div className="mb-1.5">
            <SpeakerRow
              speakers={occurrence.speakers}
              original={occurrence.originalSpeakers}
              dimmed={occurrence.cancelled}
            />
          </div>
          <p className="text-muted-foreground mb-1.5 text-[11.5px]">
            {place.name} · {formatDistance(item.distanceMeters)}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {occurrence.cancelled ? (
              <Badge variant="destructive">Libur</Badge>
            ) : inProgress ? (
              <Badge>Sedang berlangsung</Badge>
            ) : null}
            {occurrence.originalSpeakers && !occurrence.cancelled ? (
              <Badge variant="outline">Ganti Pemateri</Badge>
            ) : null}
            {timeChanged(item) && !occurrence.cancelled ? (
              <Badge variant="outline">Jam berubah</Badge>
            ) : null}
            <StatusBadge proposal={proposal} />
          </div>
        </div>
      </article>
    </Link>
  );
}
