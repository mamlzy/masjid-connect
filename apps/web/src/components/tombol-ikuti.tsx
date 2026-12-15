import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, Plus } from "lucide-react";

import { orpc } from "@/lib/orpc";

type Target = { jenis: "pemateri" | "tempat"; id: string };

/**
 * Status Ikuti satu Pemateri atau Tempat untuk Pengguna yang login, plus aksi untuk
 * mengubahnya. Pengunjung anonim diarahkan ke Profil untuk masuk.
 */
export function useIkuti(target: Target) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: saya } = useQuery(orpc.profil.saya.queryOptions());
  const { data: daftar } = useQuery({ ...orpc.ikuti.daftar.queryOptions(), enabled: !!saya });
  const diikuti = daftar?.[target.jenis].some((x) => x.id === target.id) ?? false;

  const segarkan = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: orpc.ikuti.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.kajianku.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.tempat.detail.key() }),
    ]);
  const tambah = useMutation(orpc.ikuti.tambah.mutationOptions({ onSuccess: segarkan }));
  const hapus = useMutation(orpc.ikuti.hapus.mutationOptions({ onSuccess: segarkan }));

  return {
    diikuti,
    sedang: tambah.isPending || hapus.isPending,
    ubah() {
      if (!saya) return void navigate({ to: "/profil" });
      (diikuti ? hapus : tambah).mutate(target);
    },
  };
}

/** Tombol "Ikuti" / "Diikuti" untuk Pemateri atau Tempat. */
export function TombolIkuti({
  className,
  size = "default",
  ...target
}: Target & { className?: string; size?: "default" | "sm" }) {
  const { diikuti, sedang, ubah } = useIkuti(target);
  return (
    <Button
      size={size}
      variant={diikuti ? "soft" : "default"}
      aria-pressed={diikuti}
      disabled={sedang}
      onClick={ubah}
      className={cn(size === "sm" && "h-6 rounded-full px-2.5 text-[11px]", className)}
    >
      {diikuti ? <Check /> : <Plus />}
      {diikuti ? "Diikuti" : "Ikuti"}
    </Button>
  );
}
