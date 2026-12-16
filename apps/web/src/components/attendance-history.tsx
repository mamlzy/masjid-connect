import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { dayOf, dayName } from "@workspace/schedule";
import { Card, CardContent } from "@workspace/ui/components/card";
import { CalendarCheck } from "lucide-react";
import { useState } from "react";

import { orpc } from "@/lib/orpc";
import { formatShortDate } from "@/lib/place";

const START = 5;

/** The signed-in User's Attendance history. Only its owner can see it. */
export function AttendanceHistory() {
  const { data: history, isPending } = useQuery(orpc.attendance.history.queryOptions());
  const [all, setAll] = useState(false);
  const visible = all ? history : history?.slice(0, START);

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-extrabold tracking-tight">Riwayat Kehadiran</h2>
          {history?.length ? (
            <span className="text-muted-foreground text-xs font-semibold">
              {history.length} Sesi
            </span>
          ) : null}
        </div>
        {isPending ? (
          <p className="text-muted-foreground text-sm">Memuat…</p>
        ) : !visible?.length ? (
          <p className="text-muted-foreground text-sm">
            Belum ada. Tekan "Saya hadir" di Kajianku setelah kajian dimulai.
          </p>
        ) : (
          <ul className="grid gap-2.5">
            {visible.map((attendance) => (
              <li
                key={`${attendance.lecture.id}-${attendance.date}`}
                className="flex items-start gap-2.5"
              >
                <span className="bg-primary-soft text-primary-ink grid size-8 shrink-0 place-items-center rounded-full">
                  <CalendarCheck className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{attendance.lecture.title}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {dayName(dayOf(attendance.date))}, {formatShortDate(attendance.date)} ·{" "}
                    <Link
                      to="/tempat/$id"
                      params={{ id: attendance.place.id }}
                      className="hover:underline"
                    >
                      {attendance.place.name}
                    </Link>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {history && history.length > START && !all ? (
          <button
            type="button"
            className="text-primary-ink justify-self-start text-xs font-bold"
            onClick={() => setAll(true)}
          >
            Lihat semua
          </button>
        ) : null}
        <p className="text-muted-foreground text-xs">Hanya kamu yang bisa melihat ini.</p>
      </CardContent>
    </Card>
  );
}
