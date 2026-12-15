import { Button } from "@workspace/ui/components/button";
import { Share2 } from "lucide-react";
import type * as React from "react";

import { bagikan, type IsiBagikan } from "@/lib/bagikan";

/** Tombol Bagikan: lembar bagikan HP, atau WhatsApp bila tidak tersedia. */
export function TombolBagikan({
  isi,
  children = "Bagikan",
  ...props
}: { isi: () => IsiBagikan; children?: React.ReactNode } & Omit<
  React.ComponentProps<typeof Button>,
  "onClick" | "children"
>) {
  return (
    <Button type="button" onClick={() => void bagikan(isi())} {...props}>
      <Share2 />
      {children}
    </Button>
  );
}
