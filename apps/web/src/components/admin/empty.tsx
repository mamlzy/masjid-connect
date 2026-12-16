import type { LucideIcon } from "lucide-react";

/** Keadaan kosong sebuah bagian panel Admin. */
export function AdminEmpty({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="text-muted-foreground grid justify-items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center">
      <Icon className="size-8" />
      <p className="font-bold">{text}</p>
    </div>
  );
}
