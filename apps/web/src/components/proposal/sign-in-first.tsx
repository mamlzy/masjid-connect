import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { useState } from "react";

import { signInWithGoogle } from "@/lib/auth-client";

/** Kartu untuk anonim di form Usulan: masuk dulu, lalu kembali ke `kembaliKe`. */
export function SignInFirst({ message, returnTo }: { message: string; returnTo: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardContent className="grid gap-3">
        <p className="font-bold">{message}</p>
        <Button
          size="lg"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signInWithGoogle(returnTo).finally(() => setBusy(false));
          }}
        >
          Masuk dengan Google
        </Button>
      </CardContent>
    </Card>
  );
}
