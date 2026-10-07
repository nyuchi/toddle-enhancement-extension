/* A flag's text, read as Markdown and drawn as elements (made-up text only). */
import { describe, expect, it } from "vitest";

import { flagTextBlocks, inlines } from "./logic";

const t = (v: string) => ({ t: "text", v });

describe("flagTextBlocks", () => {
  it("one line: one paragraph", () => {
    expect(flagTextBlocks("Sits at the front.")).toEqual([
      { kind: "p", lines: [[t("Sits at the front.")]] },
    ]);
  });

  it("line breaks are kept, blank lines start a new paragraph", () => {
    expect(flagTextBlocks("First line\r\nSecond line\n\n  \nNew paragraph")).toEqual([
      { kind: "p", lines: [[t("First line")], [t("Second line")]] },
      { kind: "p", lines: [[t("New paragraph")]] },
    ]);
  });

  it("headings, bulleted and numbered lists", () => {
    expect(
      flagTextBlocks("## Plan\n- water bottle\n* extra time\n1. step one\n2) step two\nAfter"),
    ).toEqual([
      { kind: "h", level: 2, c: [t("Plan")] },
      { kind: "ul", start: 1, items: [{ c: [t("water bottle")] }, { c: [t("extra time")] }] },
      { kind: "ol", start: 1, items: [{ c: [t("step one")] }, { c: [t("step two")] }] },
      { kind: "p", lines: [[t("After")]] },
    ]);
  });

  it("rich text is read as Markdown: paragraphs, breaks, marks, list items wrapped in paragraphs", () => {
    expect(
      flagTextBlocks(
        "<p>Allergy <strong>nuts</strong></p><p>Line a<br>Line b</p><ul><li><p>pen</p></li><li><p>card</p></li></ul><ol><li>call</li></ol><script>x()</script>",
      ),
    ).toEqual([
      { kind: "p", lines: [[t("Allergy "), { t: "strong", c: [t("nuts")] }]] },
      { kind: "p", lines: [[t("Line a")], [t("Line b")]] },
      { kind: "ul", start: 1, items: [{ c: [t("pen")] }, { c: [t("card")] }] },
      { kind: "ol", start: 1, items: [{ c: [t("call")] }] },
    ]);
  });

  it("text that only mentions < and > is not mistaken for HTML", () => {
    expect(flagTextBlocks("Score < 5 or > 9")).toEqual([
      { kind: "p", lines: [[t("Score < 5 or > 9")]] },
    ]);
  });

  it("raw HTML that is not rich text stays text, never markup", () => {
    expect(flagTextBlocks("<img src=x onerror=alert(1)>")).toEqual([
      { kind: "p", lines: [[t("<img src=x onerror=alert(1)>")]] },
    ]);
  });

  it("nothing but whitespace: nothing to draw", () => {
    expect(flagTextBlocks("  \n \n")).toEqual([]);
  });
});

describe("inlines", () => {
  it("bold, italic, code", () => {
    expect(inlines("**Epi-pen** in *bag*, code `B12`, _quiet_")).toEqual([
      { t: "strong", c: [t("Epi-pen")] },
      t(" in "),
      { t: "em", c: [t("bag")] },
      t(", code "),
      { t: "code", v: "B12" },
      t(", "),
      { t: "em", c: [t("quiet")] },
    ]);
  });

  it("https links are links; any other link keeps its words, not its address", () => {
    expect(inlines("[plan](https://example.org/p) and [x](javascript:alert`1`) and [y](http://plain.example)")).toEqual([
      { t: "link", href: "https://example.org/p", c: [t("plan")] },
      t(" and x and y"),
    ]);
  });

  it("unclosed marks and snake_case stay text", () => {
    expect(inlines("2 * 3 and file_name_here and **open")).toEqual([
      t("2 * 3 and file_name_here and **open"),
    ]);
  });
});

describe("flagTextBlocks: lists as they were written", () => {
  it("a numbered list keeps its numbers across blank lines, and its start", () => {
    expect(flagTextBlocks("1. a\n\n2. b")).toEqual([
      { kind: "ol", start: 1, items: [{ c: [t("a")] }, { c: [t("b")] }] },
    ]);
    expect(flagTextBlocks("5. Called parent")).toEqual([
      { kind: "ol", start: 5, items: [{ c: [t("Called parent")] }] },
    ]);
  });

  it("an indented item is a list of its own under the item above", () => {
    expect(flagTextBlocks("- Parent\n  - child1\n  - child2\n- Next")).toEqual([
      {
        kind: "ul",
        start: 1,
        items: [
          {
            c: [t("Parent")],
            subs: [{ kind: "ul", start: 1, items: [{ c: [t("child1")] }, { c: [t("child2")] }] }],
          },
          { c: [t("Next")] },
        ],
      },
    ]);
  });

  it("rich text: nested lists stay nested, <ol start> is kept", () => {
    expect(
      flagTextBlocks(
        '<ul><li>Parent<ul><li>child1</li><li>child2</li></ul></li></ul><ol start="3"><li>c</li><li>d</li></ol>',
      ),
    ).toEqual([
      {
        kind: "ul",
        start: 1,
        items: [
          {
            c: [t("Parent")],
            subs: [{ kind: "ul", start: 1, items: [{ c: [t("child1")] }, { c: [t("child2")] }] }],
          },
        ],
      },
      { kind: "ol", start: 3, items: [{ c: [t("c")] }, { c: [t("d")] }] },
    ]);
  });

  it("rich text: a link with no usable address keeps its words only", () => {
    expect(flagTextBlocks('<p>Ask <a>Ms Moyo</a> or <a href="https://x.org/a b">doc</a> today</p>')).toEqual([
      { kind: "p", lines: [[t("Ask Ms Moyo or doc today")]] },
    ]);
  });
});

describe("flagTextBlocks: deeper and mixed nesting", () => {
  it("nothing is lost when an item gets a second list, of either kind", () => {
    expect(flagTextBlocks("- a\n    - b\n  - c")).toEqual([
      {
        kind: "ul",
        start: 1,
        items: [
          {
            c: [t("a")],
            subs: [
              { kind: "ul", start: 1, items: [{ c: [t("b")] }] },
              { kind: "ul", start: 1, items: [{ c: [t("c")] }] },
            ],
          },
        ],
      },
    ]);
    expect(flagTextBlocks("- a\n  - b\n  1. c")).toEqual([
      {
        kind: "ul",
        start: 1,
        items: [
          {
            c: [t("a")],
            subs: [
              { kind: "ul", start: 1, items: [{ c: [t("b")] }] },
              { kind: "ol", start: 1, items: [{ c: [t("c")] }] },
            ],
          },
        ],
      },
    ]);
  });
});
