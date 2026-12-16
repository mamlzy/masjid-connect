import { Button } from "@workspace/ui/components/button";
import { Share2 } from "lucide-react";
import type * as React from "react";

import { share, type ShareContent } from "@/lib/share";

/** Share button: the phone's share sheet, or WhatsApp when it is unavailable. */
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
