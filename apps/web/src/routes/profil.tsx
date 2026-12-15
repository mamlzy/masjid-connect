import { createFileRoute } from "@tanstack/react-router";

import { EmptyPage } from "@/components/empty-page";

export const Route = createFileRoute("/profil")({
  component: () => <EmptyPage title="Profil" />,
});
