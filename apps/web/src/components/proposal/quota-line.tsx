import type { Outputs } from "@/lib/orpc";

/** How many Proposals the User may still send today; nothing without a limit (an Admin). */
export function QuotaLine({ quota }: { quota: Outputs["proposal"]["quota"] | undefined }) {
  if (!quota || quota.limit === null) return null;
  return (
    <p className="text-muted-foreground text-center text-xs">
      {quota.remaining === 0
        ? `Batas ${quota.limit} Usulan per hari tercapai. Coba lagi besok.`
        : `Sisa ${quota.remaining} dari ${quota.limit} Usulan hari ini${quota.newAccount ? " (akun baru)" : ""}.`}
    </p>
  );
}
