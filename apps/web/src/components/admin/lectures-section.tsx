import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { STATUS_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Input } from "@workspace/ui/components/input";
import { Search } from "lucide-react";
import { useState } from "react";

import { DiscontinueButton } from "@/components/admin/discontinue-button";
import { orpc } from "@/lib/orpc";
import { speakerName } from "@/lib/place";
import { useDebounce } from "@/lib/use-debounce";

/** Search visible Lectures, then mark one Discontinued. */
export function LectureSection() {
  const [q, setQ] = useState("");
  const word = useDebounce(q.trim(), 300);
  const result = useQuery({
    ...orpc.search.combined.queryOptions({ input: { q: word } }),
    enabled: word.length >= 2,
    placeholderData: keepPreviousData,
  });

  return (
    <section className="grid gap-4" aria-label="Kajian Berhenti">
      <p className="text-muted-foreground text-sm">
        Kajian yang sudah tidak diadakan lagi bisa langsung ditetapkan Berhenti tanpa menunggu
        Usulan Edit.
      </p>
      <div className="relative">
        <label htmlFor="admin-lecture-search" className="sr-only">
          Cari Kajian
        </label>
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          id="admin-lecture-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Judul atau tema Kajian"
          className="pl-9"
        />
      </div>

      {word.length < 2 ? null : result.isError ? (
        <p className="text-destructive text-sm">Gagal mencari.</p>
      ) : !result.data ? (
        <div className="bg-secondary h-24 animate-pulse rounded-xl" />
      ) : result.data.lectures.length ? (
        <ul className="grid gap-3">
          {result.data.lectures.map((lecture) => (
            <li key={lecture.id} className="bg-card shadow-soft grid gap-2 rounded-xl border p-4">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <Link
                    to="/kajian/$id"
                    params={{ id: lecture.id }}
                    className="font-extrabold hover:underline"
                  >
                    {lecture.title}
                  </Link>
                  <p className="text-muted-foreground text-sm">
                    {[lecture.place.name, ...lecture.speakers.map(speakerName)].join(" · ")}
                  </p>
                </div>
                <Badge variant={lecture.status === "proposed" ? "proposed" : "verified"}>
                  {STATUS_LABEL[lecture.status]}
                </Badge>
              </div>
              <DiscontinueButton lectureId={lecture.id} className="justify-self-start" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">Tidak ada Kajian yang cocok.</p>
      )}
    </section>
  );
}
