import { Link } from "@tanstack/react-router";
import { PRAYER_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, Radio } from "lucide-react";

import { SpeakerAvatar } from "@/components/speaker-avatar";
import type { Outputs } from "@/lib/orpc";
import { formatShortDate, speakerName } from "@/lib/place";

export type AreaOccurrence = Outputs["occurrence"]["inArea"]["occurrences"][number];

/** Small card in the Map bottom sheet (prototype variant B): time, title, Speakers, Place. */
export function AreaOccurrenceCard({
  item,
  showDate,
}: {
  item: AreaOccurrence;
  /** The list spans more than one day: show the date. */
  showDate: boolean;
}) {
  const { lecture, occurrence, place } = item;
  const proposal = lecture.status === "proposed" || place.status === "proposed";
  const afterPrayer =
    lecture.timing.kind === "after_prayer" &&
    !occurrence.exceptions.some((exception) => exception.kind === "time_changed")
      ? PRAYER_LABEL[lecture.timing.prayer]
      : null;
  const time = `${occurrence.estimate ? "~" : ""}${occurrence.startTime} ${place.timeZone}`;
  const speakers = occurrence.speakers;
  return (
    <Link
      to="/kajian/$id"
      params={{ id: lecture.id }}
      className={cn(
        "bg-card grid w-60 gap-1.5 rounded-xl border p-3 text-left",
        proposal ? "border-dashed bg-transparent" : "shadow-soft",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <b
          className={cn(
            "text-primary-ink truncate text-xs",
            proposal && "text-muted-foreground",
            occurrence.cancelled && "line-through opacity-55",
          )}
        >
          {showDate ? `${formatShortDate(occurrence.date)} · ` : null}
          {afterPrayer ? `Ba'da ${afterPrayer} · ${time}` : time}
        </b>
        {proposal ? (
          <Badge variant="proposed">Usulan</Badge>
        ) : (
          <Badge variant="verified" aria-label="Terverifikasi">
            <BadgeCheck />
          </Badge>
        )}
      </div>
      <h3
        className={cn(
          "line-clamp-2 text-sm leading-snug font-extrabold",
          occurrence.cancelled && "line-through opacity-55",
        )}
      >
        {lecture.title}
      </h3>
      <div className="flex min-w-0 items-center gap-2">
        {speakers.length ? <SpeakerAvatar gender={speakers[0]!.gender} className="size-7" /> : null}
        <div className="min-w-0 text-xs">
          {speakers.length ? (
            <b className="block truncate">{speakers.map(speakerName).join(", ")}</b>
          ) : null}
          <span className="text-muted-foreground block truncate">{place.name}</span>
        </div>
      </div>
      {occurrence.cancelled || lecture.livestreamUrl || lecture.audience === "women" ? (
        <div className="flex flex-wrap gap-1">
          {occurrence.cancelled ? <Badge variant="destructive">Libur</Badge> : null}
          {lecture.audience === "women" ? <Badge variant="outline">Khusus muslimah</Badge> : null}
          {lecture.livestreamUrl ? (
            <Badge variant="outline">
              <Radio />
              Live
            </Badge>
          ) : null}
        </div>
      ) : null}
    </Link>
  );
}
