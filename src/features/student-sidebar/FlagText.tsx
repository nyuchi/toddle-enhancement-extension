/**
 * A flag's text, drawn from its Markdown (logic.ts, flagTextBlocks: the
 * text read into typed blocks and inlines) as React elements. Nothing in it
 * is ever HTML on Toddle's page, and a link's address only ever comes from
 * safeLink (https only) by way of inlines().
 */
import { flagTextBlocks, type Inline, type ListBlock } from "./logic";

export function FlagText({ text }: { text: string }) {
  return (
    <div className="tee-sb-muted tee-sb-flag-text">
      {flagTextBlocks(text).map((b, i) => {
        if (b.kind === "h")
          return (
            <p key={i} className="tee-sb-flag-heading">
              <Inlines c={b.c} />
            </p>
          );
        if (b.kind === "p")
          return (
            <p key={i}>
              {b.lines.map((l, j) => (
                <span key={j}>
                  {j ? <br /> : null}
                  <Inlines c={l} />
                </span>
              ))}
            </p>
          );
        return <List key={i} list={b} />;
      })}
    </div>
  );
}

function List({ list }: { list: ListBlock }) {
  const items = list.items.map((it, j) => (
    <li key={j}>
      <Inlines c={it.c} />
      {it.subs?.map((sub, k) => <List key={k} list={sub} />)}
    </li>
  ));
  return list.kind === "ul" ? (
    <ul>{items}</ul>
  ) : (
    <ol start={list.start === 1 ? undefined : list.start}>{items}</ol>
  );
}

function Inlines({ c }: { c: Inline[] }) {
  return (
    <>
      {c.map((x, i) =>
        x.t === "text" ? (
          <span key={i}>{x.v}</span>
        ) : x.t === "code" ? (
          <code key={i}>{x.v}</code>
        ) : x.t === "strong" ? (
          <strong key={i}>
            <Inlines c={x.c} />
          </strong>
        ) : x.t === "em" ? (
          <em key={i}>
            <Inlines c={x.c} />
          </em>
        ) : (
          <a
            key={i}
            className="tee-sb-flag-inline-link"
            href={x.href}
            target="_blank"
            rel="noopener noreferrer"
            title={x.href}
          >
            <Inlines c={x.c} />
          </a>
        ),
      )}
    </>
  );
}
