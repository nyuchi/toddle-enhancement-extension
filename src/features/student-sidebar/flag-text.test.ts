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
      { kind: "ul", items: [[t("water bottle")], [t("extra time")]] },
      { kind: "ol", items: [[t("step one")], [t("step two")]] },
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
      { kind: "ul", items: [[t("pen")], [t("card")]] },
      { kind: "ol", items: [[t("call")]] },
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
