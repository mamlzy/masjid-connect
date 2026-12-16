import { PRAYER_LABEL } from "@workspace/db/label";
import { DAYS, dayName, PRAYERS, type Day, type PrayerName } from "@workspace/schedule";
import {
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSet,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui/components/toggle-group";
import type { ReactNode } from "react";

import type { LectureFields, PatternKind, FieldErrors } from "@/lib/lecture-proposal";

const PATTERN_KINDS: Record<PatternKind, string> = {
  weekly: "Mingguan",
  monthly: "Bulanan",
  one_off: "Sekali",
};

const DAY_NAMES = Object.fromEntries(DAYS.map((h) => [h, dayName(h)])) as Record<Day, string>;
const PRAYER_OPTION_NAMES = Object.fromEntries(PRAYERS.map((s) => [s, PRAYER_LABEL[s]])) as Record<
  PrayerName,
  string
>;

export type LectureScheduleFields = Pick<
  LectureFields,
  | "patternKind"
  | "weeklyDays"
  | "monthlyDay"
  | "weeksOfMonth"
  | "date"
  | "timingKind"
  | "time"
  | "prayer"
>;

/** Fieldset Jadwal (pola) dan Waktu dari form Kajian, dipakai form Usulan dan Usulan Edit. */
export function ScheduleFields({
  fields,
  errors,
  today,
  update,
  mark,
}: {
  fields: LectureScheduleFields;
  errors: FieldErrors;
  /** Tanggal hari ini di Tempat; tanggal Sekali tidak boleh sebelum ini. */
  today: string;
  update: (partial: Partial<LectureScheduleFields>) => void;
  /** Penanda tambahan di judul fieldset (misal "Periksa" dari poster). */
  mark?: { pattern?: ReactNode; timing?: ReactNode };
}) {
  return (
    <>
      <FieldSet>
        <FieldLegend>
          Jadwal
          {mark?.pattern}
        </FieldLegend>
        <Choice
          label="Jenis jadwal"
          selected={fields.patternKind}
          options={PATTERN_KINDS}
          onChange={(patternKind) => update({ patternKind })}
        />
        {fields.patternKind === "weekly" ? (
          <MultiChoice
            label="Hari"
            selected={fields.weeklyDays}
            options={DAY_NAMES}
            onChange={(weeklyDays) => update({ weeklyDays })}
          />
        ) : fields.patternKind === "monthly" ? (
          <>
            <Choice
              label="Hari"
              selected={fields.monthlyDay}
              options={DAY_NAMES}
              onChange={(monthlyDay) => update({ monthlyDay })}
            />
            <MultiChoice
              label="Pekan ke-"
              selected={fields.weeksOfMonth.map(String)}
              options={{ 1: "1", 2: "2", 3: "3", 4: "4", 5: "5" }}
              onChange={(week) => update({ weeksOfMonth: week.map(Number) })}
            />
            <FieldDescription>Misal Sabtu pekan ke-1 dan ke-3 setiap bulan.</FieldDescription>
          </>
        ) : (
          <Input
            type="date"
            aria-label="Tanggal"
            min={today}
            value={fields.date}
            aria-invalid={errors.pattern ? true : undefined}
            onValueChange={(date) => update({ date })}
          />
        )}
        <FieldError>{errors.pattern}</FieldError>
      </FieldSet>

      <FieldSet>
        <FieldLegend>
          Waktu
          {mark?.timing}
        </FieldLegend>
        <Choice
          label="Jenis waktu"
          selected={fields.timingKind}
          options={{ fixed: "Jam pasti", after_prayer: "Ba'da sholat" }}
          onChange={(timingKind) => update({ timingKind })}
        />
        {fields.timingKind === "fixed" ? (
          <Input
            type="time"
            aria-label="Jam mulai"
            value={fields.time}
            aria-invalid={errors.timing ? true : undefined}
            onValueChange={(time) => update({ time })}
            className="w-36"
          />
        ) : (
          <Choice
            label="Sholat"
            selected={fields.prayer}
            options={PRAYER_OPTION_NAMES}
            onChange={(prayer) => update({ prayer })}
          />
        )}
        <FieldError>{errors.timing}</FieldError>
      </FieldSet>
    </>
  );
}

/** Pilih satu dari beberapa chip. */
export function Choice<T extends string>({
  label,
  selected: chosen,
  options,
  onChange,
}: {
  label: string;
  selected: T | null;
  options: Record<T, ReactNode>;
  onChange: (selected: T) => void;
}) {
  return (
    <ToggleGroup<T>
      aria-label={label}
      deselectable={false}
      value={chosen ? [chosen] : []}
      onValueChange={([v]) => v && onChange(v)}
    >
      {(Object.keys(options) as T[]).map((k) => (
        <ToggleGroupItem key={k} value={k}>
          {options[k]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Pilih nol atau lebih chip. */
export function MultiChoice<T extends string>({
  label,
  selected,
  options,
  onChange,
}: {
  label: string;
  selected: T[];
  options: Record<T, ReactNode>;
  onChange: (selected: T[]) => void;
}) {
  return (
    <ToggleGroup<T> aria-label={label} multiple value={selected} onValueChange={onChange}>
      {(Object.keys(options) as T[]).map((k) => (
        <ToggleGroupItem key={k} value={k}>
          {options[k]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
