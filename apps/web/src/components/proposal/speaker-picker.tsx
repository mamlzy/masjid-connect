import { useQuery } from "@tanstack/react-query";
import { genderFromHonorific, COMMON_HONORIFICS, type Gender } from "@workspace/db/honorifics";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui/components/toggle-group";
import { Plus, Search, X } from "lucide-react";
import { useDeferredValue, useId, useState } from "react";

import { SpeakerAvatar } from "@/components/speaker-avatar";
import type { FieldErrors, SpeakerField } from "@/lib/lecture-proposal";
import { orpc } from "@/lib/orpc";
import { speakerName } from "@/lib/place";

type NewSpeaker = Extract<SpeakerField, { kind: "new" }>;

/**
 * A Lecture's Speakers (zero or more): picked from a list by searching name or alias, or
 * proposed as new. Gender is asked only when the honorific is neutral.
 */
export function SpeakerPicker({
  value,
  onChange,
  errors,
}: {
  value: SpeakerField[];
  onChange: (speakers: SpeakerField[]) => void;
  errors: FieldErrors;
}) {
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const result = useQuery({
    ...orpc.speaker.search.queryOptions({ input: { q } }),
    enabled: q.length >= 2,
    staleTime: 30_000,
  });
  const selectedIds = new Set(
    value.flatMap((speaker) => (speaker.kind === "existing" ? [speaker.id] : [])),
  );
  const choice = (result.data ?? []).filter((speaker) => !selectedIds.has(speaker.id));
  const updateNew = (key: string, update: Partial<NewSpeaker>) =>
    onChange(
      value.map((speaker) =>
        speaker.kind === "new" && speaker.key === key ? { ...speaker, ...update } : speaker,
      ),
    );

  return (
    <div className="grid gap-2.5">
      {value.length ? (
        <ul className="grid gap-2">
          {value.map((speaker) => {
            const key = speaker.kind === "existing" ? speaker.id : speaker.key;
            const remove = () =>
              onChange(value.filter((x) => (x.kind === "existing" ? x.id : x.key) !== key));
            return speaker.kind === "existing" ? (
              <li
                key={key}
                className="bg-card flex items-center gap-2.5 rounded-xl border px-3 py-2"
              >
                <SpeakerAvatar gender={speaker.gender} className="size-8" />
                <span className="flex-1 text-sm font-bold">{speakerName(speaker)}</span>
                <RemoveButton onClick={remove} name={speaker.name} />
              </li>
            ) : (
              <NewSpeakerFields
                key={key}
                speakers={speaker}
                onChange={(update) => updateNew(speaker.key, update)}
                onRemove={remove}
                errors={errors}
              />
            );
          })}
        </ul>
      ) : null}

      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          type="search"
          aria-label="Cari Pemateri"
          placeholder="Cari nama atau alias, misal UAH"
          value={search}
          onValueChange={(v) => setSearch(v)}
          className="pl-9"
        />
      </div>
      {q.length >= 2 ? (
        <ul className="bg-card divide-border divide-y overflow-hidden rounded-xl border">
          {choice.map((speaker) => (
            <li key={speaker.id}>
              <button
                type="button"
                className="hover:bg-secondary flex w-full items-center gap-2.5 px-3 py-2 text-left"
                onClick={() => {
                  onChange([
                    ...value,
                    {
                      kind: "existing",
                      id: speaker.id,
                      name: speaker.name,
                      honorific: speaker.honorific,
                      gender: speaker.gender,
                    },
                  ]);
                  setSearch("");
                }}
              >
                <SpeakerAvatar gender={speaker.gender} className="size-8" />
                <span className="grid flex-1">
                  <span className="text-sm font-bold">{speakerName(speaker)}</span>
                  {speaker.alias.length ? (
                    <span className="text-muted-foreground text-xs">
                      {speaker.alias.join(", ")}
                    </span>
                  ) : null}
                </span>
                {speaker.status === "proposed" ? <Badge variant="proposed">Usulan</Badge> : null}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="text-primary-ink hover:bg-secondary flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-bold"
              onClick={() => {
                onChange([...value, newSpeaker(search.trim())]);
                setSearch("");
              }}
            >
              <Plus className="size-4" />
              {result.isFetching && !choice.length
                ? "Mencari…"
                : `Usulkan Pemateri baru "${search.trim()}"`}
            </button>
          </li>
        </ul>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => onChange([...value, newSpeaker("")])}
        >
          <Plus />
          Pemateri baru
        </Button>
      )}
    </div>
  );
}

let reorderNew = 0;
function newSpeaker(name: string): NewSpeaker {
  reorderNew += 1;
  return { kind: "new", key: `baru-${reorderNew}`, name, honorific: "", alias: "", gender: null };
}

function NewSpeakerFields({
  speakers,
  onChange,
  onRemove,
  errors,
}: {
  speakers: NewSpeaker;
  onChange: (update: Partial<NewSpeaker>) => void;
  onRemove: () => void;
  errors: FieldErrors;
}) {
  const id = useId();
  // A new Speaker an Admin enters is Verified right away, so it is never a Proposal.
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const fromHonorific = genderFromHonorific(speakers.honorific);
  const nameError = errors[`speakers.${speakers.key}.name`];
  const genderError = errors[`speakers.${speakers.key}.gender`];

  return (
    <li className="bg-card grid gap-3 rounded-xl border border-dashed p-3">
      <div className="flex items-center gap-2">
        <SpeakerAvatar gender={fromHonorific ?? speakers.gender ?? "male"} className="size-8" />
        <span className="flex-1 text-sm font-bold">Pemateri baru</span>
        {me?.role === "admin" ? null : <Badge variant="proposed">Usulan</Badge>}
        <RemoveButton onClick={onRemove} name={speakers.name || "Pemateri baru"} />
      </div>
      <div className="grid grid-cols-[7rem_1fr] gap-2">
        <Field>
          <FieldLabel htmlFor={`${id}-honorific`}>Gelar</FieldLabel>
          <Input
            id={`${id}-honorific`}
            list={`${id}-honorific-list`}
            placeholder="Ustadz"
            value={speakers.honorific}
            onValueChange={(honorific) => onChange({ honorific })}
          />
          <datalist id={`${id}-honorific-list`}>
            {COMMON_HONORIFICS.map((honorific) => (
              <option key={honorific} value={honorific}>
                {honorific}
              </option>
            ))}
          </datalist>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>Nama</FieldLabel>
          <Input
            id={`${id}-name`}
            placeholder="Nama tanpa gelar"
            value={speakers.name}
            aria-invalid={nameError ? true : undefined}
            onValueChange={(name) => onChange({ name })}
          />
          <FieldError>{nameError}</FieldError>
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-alias`}>Alias (opsional)</FieldLabel>
        <Input
          id={`${id}-alias`}
          placeholder="Pisahkan dengan koma, misal UAH, Adi Hidayat"
          value={speakers.alias}
          onValueChange={(alias) => onChange({ alias })}
        />
      </Field>
      {fromHonorific ? null : (
        <Field>
          <FieldLabel id={`${id}-gender`}>Gender</FieldLabel>
          <ToggleGroup<Gender>
            aria-labelledby={`${id}-gender`}
            value={speakers.gender ? [speakers.gender] : []}
            onValueChange={([gender]) => onChange({ gender: gender ?? null })}
          >
            <ToggleGroupItem value="male">Pria</ToggleGroupItem>
            <ToggleGroupItem value="female">Wanita</ToggleGroupItem>
          </ToggleGroup>
          <FieldError>{genderError}</FieldError>
        </Field>
      )}
    </li>
  );
}

function RemoveButton({ onClick, name }: { onClick: () => void; name: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={`Hapus ${name}`}
      onClick={onClick}
    >
      <X />
    </Button>
  );
}
