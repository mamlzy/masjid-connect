import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { STATUS_LABEL } from "@workspace/db/label";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { ArrowDown, Merge, Search, X } from "lucide-react";
import { useId, useState } from "react";

import { SpeakerAvatar } from "@/components/speaker-avatar";
import { useRefreshAfterAction } from "@/lib/admin";
import { orpc, type Outputs } from "@/lib/orpc";
import { fullName } from "@/lib/speaker";
import { useDebounce } from "@/lib/use-debounce";

type SelectedSpeaker = Outputs["speaker"]["search"][number];

/** Merge duplicate Speakers: the source's Lectures, aliases, and followers move to the target. */
export function MergeSection() {
  const [source, setSource] = useState<SelectedSpeaker | null>(null);
  const [target, setTarget] = useState<SelectedSpeaker | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [done, setDone] = useState<{ source: string; target: SelectedSpeaker } | null>(null);
  const refresh = useRefreshAfterAction();
  const merge = useMutation(
    orpc.admin.speaker.merge.mutationOptions({
      onSuccess: async () => {
        setDone({ source: fullName(source!), target: target! });
        setSource(null);
        setTarget(null);
        setConfirmed(false);
        await refresh();
      },
    }),
  );
  const same = !!source && source.id === target?.id;

  return (
    <section className="grid max-w-xl gap-4" aria-label="Gabung Pemateri">
      <p className="text-muted-foreground text-sm">
        Untuk Pemateri yang tercatat dua kali (misal “UAH” dan “Adi Hidayat”). Nama sumber menjadi
        alias tujuan, jadi pencarian dengan nama lama tetap menemukannya.
      </p>

      {done ? (
        <output className="bg-primary-soft text-primary-ink block rounded-lg px-3 py-2 text-sm">
          {done.source} digabung ke{" "}
          <Link to="/pemateri/$id" params={{ id: done.target.id }} className="font-bold underline">
            {fullName(done.target)}
          </Link>
          .
        </output>
      ) : null}

      <SpeakerPicker
        label="Sumber (dihapus dari pencarian)"
        selected={source}
        onSelect={(speaker) => {
          setSource(speaker);
          setConfirmed(false);
          setDone(null);
        }}
      />
      <ArrowDown className="text-muted-foreground size-5 justify-self-center" />
      <SpeakerPicker
        label="Tujuan (yang dipertahankan)"
        selected={target}
        onSelect={(speaker) => {
          setTarget(speaker);
          setConfirmed(false);
          setDone(null);
        }}
      />

      {same ? <p className="text-destructive text-sm">Pilih dua Pemateri yang berbeda.</p> : null}
      {merge.error ? <p className="text-destructive text-sm">{merge.error.message}</p> : null}

      {source && target && !same ? (
        confirmed ? (
          <div className="bg-card grid gap-2 rounded-xl border p-3">
            <p className="text-sm">
              Gabungkan <b>{fullName(source)}</b> ke <b>{fullName(target)}</b>? Ini tidak bisa
              dibatalkan.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                disabled={merge.isPending}
                onClick={() => setConfirmed(false)}
              >
                Batal
              </Button>
              <Button
                variant="destructive"
                disabled={merge.isPending}
                onClick={() => merge.mutate({ sourceId: source.id, targetId: target.id })}
              >
                {merge.isPending ? "Menggabungkan…" : "Ya, gabungkan"}
              </Button>
            </div>
          </div>
        ) : (
          <Button onClick={() => setConfirmed(true)}>
            <Merge />
            Gabungkan
          </Button>
        )
      ) : null}
    </section>
  );
}

function SpeakerPicker({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: SelectedSpeaker | null;
  onSelect: (speaker: SelectedSpeaker | null) => void;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const word = useDebounce(q.trim(), 300);
  const result = useQuery({
    ...orpc.speaker.search.queryOptions({ input: { q: word } }),
    enabled: !selected && word.length >= 2,
    placeholderData: keepPreviousData,
  });

  if (selected) {
    return (
      <div className="grid gap-1.5">
        <p className="text-xs font-bold">{label}</p>
        <div className="bg-card flex items-center gap-3 rounded-xl border p-3">
          <SpeakerAvatar gender={selected.gender} className="size-9" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-extrabold">{fullName(selected)}</p>
            {selected.alias.length ? (
              <p className="text-muted-foreground truncate text-xs">{selected.alias.join(", ")}</p>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Ganti ${label.toLowerCase()}`}
            onClick={() => onSelect(null)}
          >
            <X />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs font-bold">
        {label}
      </label>
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          id={id}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nama atau alias Pemateri"
          className="pl-9"
        />
      </div>
      {word.length < 2 ? null : result.isError ? (
        <p className="text-destructive text-sm">Gagal mencari.</p>
      ) : !result.data ? (
        <div className="bg-secondary h-12 animate-pulse rounded-xl" />
      ) : result.data.length ? (
        <ul className="divide-border bg-card grid divide-y rounded-xl border">
          {result.data.map((speaker) => (
            <li key={speaker.id}>
              <button
                type="button"
                className="hover:bg-secondary flex w-full items-center gap-3 px-3 py-2 text-left"
                onClick={() => {
                  onSelect(speaker);
                  setQ("");
                }}
              >
                <SpeakerAvatar gender={speaker.gender} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{fullName(speaker)}</span>
                  {speaker.alias.length ? (
                    <span className="text-muted-foreground block truncate text-xs">
                      {speaker.alias.join(", ")}
                    </span>
                  ) : null}
                </span>
                <span className="text-muted-foreground text-xs">
                  {STATUS_LABEL[speaker.status]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">Tidak ada Pemateri yang cocok.</p>
      )}
    </div>
  );
}
