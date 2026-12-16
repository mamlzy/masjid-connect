import type { Gender } from "@workspace/db/honorifics";
import { cn } from "@workspace/ui/lib/utils";

const FACE_COLORS = { fill: "light-dark(#e9d6bf, #cdb89f)" };

/**
 * Speaker photo placeholder by gender: a silhouette with a peci (men) or a hijab (women).
 * Where space is tight, use `InitialsAvatar` (components/initials-avatar).
 */
export function SpeakerAvatar({
  gender,
  className,
  label,
  photo,
}: {
  gender: Gender;
  className?: string;
  /** Alt text; leave empty when the name is already written next to it. */
  label?: string;
  /** Admin-approved photo; without one, the silhouette shows. */
  photo?: string | null;
}) {
  if (photo) {
    return (
      <img
        src={photo}
        alt={label ?? ""}
        className={cn("block size-7 shrink-0 rounded-full object-cover", className)}
      />
    );
  }
  return (
    <span
      className={cn("block size-7 shrink-0 overflow-hidden rounded-full", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg viewBox="0 0 40 40" className="block size-full">
        <rect width="40" height="40" className="fill-primary-soft" />
        {gender === "female" ? (
          <>
            <path d="M6 41c0-8.5 6-13.5 14-13.5S34 32.5 34 41z" className="fill-primary" />
            <path
              d="M10.5 22c0-7 4.2-12 9.5-12s9.5 5 9.5 12c0 4-2 7.5-4.5 8.5h-10C12.5 29.5 10.5 26 10.5 22z"
              className="fill-primary-ink"
            />
            <ellipse cx="20" cy="20.5" rx="5.2" ry="6.2" style={FACE_COLORS} />
          </>
        ) : (
          <>
            <path d="M7 41c0-8 5.8-12.5 13-12.5S33 33 33 41z" className="fill-primary" />
            <circle cx="20" cy="19" r="7" style={FACE_COLORS} />
            <path d="M12.8 15.6c0-3.4 3.2-5.3 7.2-5.3s7.2 1.9 7.2 5.3v.9H12.8z" fill="#1e2823" />
          </>
        )}
      </svg>
    </span>
  );
}
