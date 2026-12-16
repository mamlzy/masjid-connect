import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, Plus } from "lucide-react";

import { orpc } from "@/lib/orpc";

type Target = { kind: "speaker" | "place"; id: string };

/**
 * Follow status of one Speaker or Place for the signed-in User, plus the action to change
 * it. Anonymous Visitors are sent to Profile to sign in.
 */
export function useFollow(target: Target) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const { data: list } = useQuery({ ...orpc.follow.list.queryOptions(), enabled: !!me });
  const followedList = target.kind === "speaker" ? list?.speakers : list?.places;
  const followed = followedList?.some((x) => x.id === target.id) ?? false;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: orpc.follow.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.myLectures.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.place.detail.key() }),
    ]);
  const add = useMutation(orpc.follow.add.mutationOptions({ onSuccess: refresh }));
  const remove = useMutation(orpc.follow.remove.mutationOptions({ onSuccess: refresh }));

  return {
    followed,
    busy: add.isPending || remove.isPending,
    update() {
      if (!me) return void navigate({ to: "/profil" });
      (followed ? remove : add).mutate(target);
    },
  };
}

/** "Ikuti" / "Diikuti" button for a Speaker or Place. */
export function FollowButton({
  className,
  size = "default",
  ...target
}: Target & { className?: string; size?: "default" | "sm" }) {
  const { followed, busy, update } = useFollow(target);
  return (
    <Button
      size={size}
      variant={followed ? "soft" : "default"}
      aria-pressed={followed}
      disabled={busy}
      onClick={update}
      className={cn(size === "sm" && "h-6 rounded-full px-2.5 text-[11px]", className)}
    >
      {followed ? <Check /> : <Plus />}
      {followed ? "Diikuti" : "Ikuti"}
    </Button>
  );
}
