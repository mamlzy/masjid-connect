import { useQueryClient } from "@tanstack/react-query";
import { readPoster, speakerCandidates, type PosterResult } from "@workspace/poster";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { ImageUp, ScanText } from "lucide-react";
import { useRef, useState } from "react";

import { orpc } from "@/lib/orpc";
import { ocrPoster, type SpeakerSearch, type OcrProgress } from "@/lib/poster";

type State =
  | { kind: "idle" }
  | { kind: "done"; filled: number; uncertain: number }
  | { kind: "running"; ocrProgress: OcrProgress }
  | { kind: "failed"; message: string };

const MAX_CANDIDATES = 5;

/**
 * Fill the proposal form from a poster photo: OCR in the browser, then the poster text reader.
 * It only fills the form; the User still reviews it and submits it themselves.
 */
export function FillFromPoster({
  today,
  onResult,
}: {
  today: string;
  /** Fills the form; returns the number of filled and uncertain columns. */
  onResult: (result: PosterResult<SpeakerSearch>) => { filled: number; uncertain: number };
}) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });

  const read = async (file: File) => {
    try {
      const text = await ocrPoster(file, (ocrProgress) =>
        setState({ kind: "running", ocrProgress }),
      );
      // Match names on the poster with existing Speakers (name and aliases).
      const searchResults = await Promise.all(
        speakerCandidates(text)
          .slice(0, MAX_CANDIDATES)
          .map((q) =>
            queryClient
              .fetchQuery(orpc.speaker.search.queryOptions({ input: { q } }))
              .catch(() => []),
          ),
      );
      const speakers = [
        ...new Map(searchResults.flat().map((speaker) => [speaker.id, speaker])).values(),
      ];
      setState({ kind: "done", ...onResult(readPoster(text, { today, speakers })) });
    } catch {
      setState({ kind: "failed", message: "Poster gagal dibaca. Coba foto lain atau isi manual." });
    }
  };

  const running = state.kind === "running";

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex items-start gap-3">
          <ScanText className="text-primary mt-0.5 size-5 shrink-0" />
          <div className="grid gap-0.5">
            <p className="text-sm font-bold">Punya posternya?</p>
            <p className="text-muted-foreground text-xs">
              Foto atau unggah poster, form terisi otomatis. Dibaca di perangkatmu.
            </p>
          </div>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void read(file);
          }}
        />
        {running ? (
          <Progress ocrProgress={state.ocrProgress} />
        ) : (
          <Button type="button" variant="soft" onClick={() => fileInput.current?.click()}>
            <ImageUp /> Pilih foto poster
          </Button>
        )}
        {state.kind === "done" ? (
          <output className="text-xs font-semibold">
            {state.filled === 0
              ? "Tidak ada yang terbaca dari poster ini. Isi manual, ya."
              : state.uncertain
                ? `${state.filled} bagian terisi. Cek yang bertanda Periksa, lalu kirim.`
                : `${state.filled} bagian terisi. Tinjau dulu, lalu kirim.`}
          </output>
        ) : null}
        {state.kind === "failed" ? (
          <p role="alert" className="text-destructive text-xs font-semibold">
            {state.message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Progress({ ocrProgress }: { ocrProgress: OcrProgress }) {
  const percent = Math.round(ocrProgress.progress * 100);
  const reading = ocrProgress.stage === "reading";
  return (
    <div className="grid gap-1.5">
      {/* No `value` while loading: an indeterminate bar, the library download has no percentage. */}
      <progress
        aria-label="Membaca poster"
        max={100}
        value={reading ? percent : undefined}
        className="[&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary h-2 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-value]:transition-[width]"
      />
      <p className="text-muted-foreground text-xs" aria-live="polite">
        {reading ? `Membaca poster… ${percent}%` : "Menyiapkan pembaca…"}
      </p>
    </div>
  );
}

/** Marker for an uncertain poster column. */
export function CheckMark({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <Badge variant="destructive" className="ml-2 align-middle">
      Periksa
    </Badge>
  );
}
