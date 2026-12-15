import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { useState } from "react";

import { masukDenganGoogle } from "@/lib/auth-client";

/** Kartu untuk anonim di form Usulan: masuk dulu, lalu kembali ke `kembaliKe`. */
export function MasukDulu({ pesan, kembaliKe }: { pesan: string; kembaliKe: string }) {
  const [sedang, setSedang] = useState(false);
  return (
    <Card>
      <CardContent className="grid gap-3">
        <p className="font-bold">{pesan}</p>
        <Button
          size="lg"
          disabled={sedang}
          onClick={() => {
            setSedang(true);
            void masukDenganGoogle(kembaliKe).finally(() => setSedang(false));
          }}
        >
          Masuk dengan Google
        </Button>
      </CardContent>
    </Card>
  );
}
