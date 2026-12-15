import type * as React from "react";

/** Placeholder for tabs whose content arrives in later tickets. */
export function EmptyPage({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-lg px-4 pt-6">
      <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
      <div className="text-muted-foreground mt-10 grid place-items-center gap-2 text-center">
        {children ?? <p>Segera hadir.</p>}
      </div>
    </main>
  );
}
