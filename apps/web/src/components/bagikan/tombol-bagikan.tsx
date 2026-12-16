import { Button } from "@workspace/ui/components/button";
import { Share2 } from "lucide-react";
import type * as React from "react";

import { share, type ShareContent } from "@/lib/bagikan";

/** Tombol Bagikan: lembar bagikan HP, atau WhatsApp bila tidak tersedia. */
export function ShareButton({
  shareContent: content,
  children = "Bagikan",
  ...props
}: { shareContent: () => ShareContent; children?: React.ReactNode } & Omit<
  React.ComponentProps<typeof Button>,
  "onClick" | "children"
>) {
  return (
    <Button type="button" onClick={() => void share(content())} {...props}>
      <Share2 />
      {children}
    </Button>
  );
}
