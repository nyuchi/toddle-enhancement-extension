import type { ReactNode } from "react";

import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utils";

/** The extension's full-size pages (the licence and welcome pages): the
    extension's icon and name, then the page, centred in Mzizi's wide
    container, which steps its side gutters up with the window. */
export function PageShell({
  title,
  kicker,
  children,
}: {
  title: string;
  kicker?: string;
  children: ReactNode;
}) {
  return (
    <Container as="main" className="flex flex-col gap-lg py-xl">
      <header className="flex items-center gap-base">
        <img
          className="app-icon size-12 shrink-0 rounded-md"
          src="/icons/icon128.png"
          width={48}
          height={48}
          alt=""
        />
        <div className="min-w-0">
          {kicker && (
            <p className="text-caption font-semibold tracking-wide text-muted-foreground uppercase">
              {kicker}
            </p>
          )}
          <h1 className="text-h4 leading-tight font-semibold">{title}</h1>
        </div>
      </header>
      {children}
    </Container>
  );
}

/** A section of a full-size page: a bordered card with its heading. */
export function Card({
  id,
  title,
  className,
  children,
}: {
  id?: string;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const h = id ? `${id}-h` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={h}
      className={cn(
        "rounded-[var(--r-card)] border border-border-subtle bg-card p-lg",
        className,
      )}
    >
      <h2 id={h} className="mb-md text-h5 leading-snug font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
