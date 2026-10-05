import type { ReactNode } from "react";

/** The extension's full-size pages (the licence and welcome pages): the
    extension's icon and name, then the page, in one readable column. */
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
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8">
      <header className="flex items-center gap-3">
        <img
          className="app-icon size-12 shrink-0 rounded-xl"
          src="/icons/icon128.png"
          width={48}
          height={48}
          alt=""
        />
        <div className="min-w-0">
          {kicker && (
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {kicker}
            </p>
          )}
          <h1 className="text-2xl leading-8 font-semibold">{title}</h1>
        </div>
      </header>
      {children}
    </main>
  );
}

/** A section of a full-size page: a bordered card with its heading. */
export function Card({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  const h = id ? `${id}-h` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={h}
      className="rounded-lg border border-border-subtle bg-card p-5"
    >
      <h2 id={h} className="mb-3 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
