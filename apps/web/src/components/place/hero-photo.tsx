import type { PlaceDetail } from "@/lib/place";

/** Illustration standing in for the hero photo until a Community Photo or Archive Photo exists. */
export function PhotoHeroPlaceholder({ kind }: { kind: PlaceDetail["kind"] }) {
  const mosque = kind === "mosque" || kind === "musalla";
  return (
    <svg
      viewBox="0 0 340 210"
      preserveAspectRatio="xMidYMid slice"
      className="block size-full"
      aria-hidden
    >
      <rect width="340" height="210" style={{ fill: "light-dark(#cfe6ee, #18303a)" }} />
      <circle cx="270" cy="50" r="18" fill="#fff" opacity=".6" />
      <rect y="170" width="340" height="40" style={{ fill: "light-dark(#b9c7b0, #1f3326)" }} />
      {mosque ? (
        <>
          <rect
            x="70"
            y="110"
            width="200"
            height="62"
            style={{ fill: "light-dark(#f4efe4, #2a3631)" }}
          />
          <path d="M120 112c0-34 50-34 50-58 0 24 50 24 50 58z" className="fill-primary" />
          <rect x="166" y="40" width="8" height="14" className="fill-primary-ink" />
          {kind === "mosque" ? (
            <>
              <rect
                x="52"
                y="60"
                width="14"
                height="112"
                style={{ fill: "light-dark(#ede6d6, #26322c)" }}
              />
              <path d="M50 60l9-22 9 22z" className="fill-primary" />
              <rect
                x="274"
                y="60"
                width="14"
                height="112"
                style={{ fill: "light-dark(#ede6d6, #26322c)" }}
              />
              <path d="M272 60l9-22 9 22z" className="fill-primary" />
            </>
          ) : null}
          {[95, 130, 165, 200, 235].map((x) => (
            <path
              key={x}
              d={`M${x} 172v-26a10 10 0 0 1 20 0v26z`}
              style={{ fill: "light-dark(#c9bfa9, #17201c)" }}
            />
          ))}
        </>
      ) : kind === "building" ? (
        <>
          <rect
            x="90"
            y="70"
            width="160"
            height="102"
            style={{ fill: "light-dark(#f4efe4, #2a3631)" }}
          />
          <rect x="90" y="62" width="160" height="10" className="fill-primary" />
          {[110, 150, 190].map((x) =>
            [86, 122].map((y) => (
              <rect
                key={`${x}-${y}`}
                x={x}
                y={y}
                width="26"
                height="22"
                rx="3"
                className="fill-primary-soft"
              />
            )),
          )}
          <rect x="155" y="140" width="30" height="32" className="fill-primary-ink" />
        </>
      ) : (
        <>
          {[60, 120, 230, 290].map((x) => (
            <g key={x}>
              <rect
                x={x - 3}
                y="140"
                width="6"
                height="32"
                style={{ fill: "light-dark(#8a7a5c, #4a3f2c)" }}
              />
              <circle cx={x} cy="128" r="22" className="fill-primary" />
            </g>
          ))}
          <path d="M150 172v-40l25-18 25 18v40z" style={{ fill: "light-dark(#f4efe4, #2a3631)" }} />
        </>
      )}
    </svg>
  );
}
