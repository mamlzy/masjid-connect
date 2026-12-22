import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";

/**
 * Shown instead of the edit form for data that is still Proposed by someone else: it cannot be
 * edited yet, only confirmed on its own page.
 */
export function NotYourProposal({ kind, id }: { kind: "lecture" | "place"; id: string }) {
  const lecture = kind === "lecture";
  const name = lecture ? "Kajian" : "Tempat";
  return (
    <Card>
      <CardContent className="grid gap-3 text-sm">
        <p>
          {name} ini belum terverifikasi. Bila datanya salah, pilih “Tidak sesuai” di halamannya.
        </p>
        <Link
          to={lecture ? "/kajian/$id" : "/tempat/$id"}
          params={{ id }}
          className={buttonVariants({ variant: "soft", className: "justify-self-start" })}
        >
          Buka halaman {name}
        </Link>
      </CardContent>
    </Card>
  );
}
