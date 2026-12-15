import { createFileRoute } from "@tanstack/react-router";

import { EmptyPage } from "@/components/empty-page";

export const Route = createFileRoute("/peta")({
  component: () => <EmptyPage title="Peta" />,
});
