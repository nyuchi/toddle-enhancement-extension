/* A flag's text keeps the shape it was typed in (made-up text only). */
import { describe, expect, it } from "vitest";

import { flagTextBlocks } from "./logic";

describe("flagTextBlocks", () => {
  it("one line: one paragraph", () => {
    expect(flagTextBlocks("Sits at the front.")).toEqual([
      { kind: "p", lines: ["Sits at the front."] },
    ]);
  });

  it("line breaks are kept, blank lines start a new paragraph", () => {
    expect(flagTextBlocks("First line\r\nSecond line\n\n  \nNew paragraph")).toEqual([
      { kind: "p", lines: ["First line", "Second line"] },
      { kind: "p", lines: ["New paragraph"] },
    ]);
  });

  it("typed lists become lists, bulleted and numbered", () => {
    expect(
      flagTextBlocks("Plan:\n- water bottle\n• extra time\n1. step one\n2) step two\nAfter"),
    ).toEqual([
      { kind: "p", lines: ["Plan:"] },
      { kind: "ul", items: ["water bottle", "extra time"] },
      { kind: "ol", items: ["step one", "step two"] },
      { kind: "p", lines: ["After"] },
    ]);
  });

  it("rich text is read as text: paragraphs, breaks and list items, never markup", () => {
    expect(
      flagTextBlocks(
        "<p>Allergy <strong>nuts</strong></p><p>Line a<br>Line b</p><ul><li>pen</li><li>card</li></ul><ol><li>call</li></ol><script>x()</script>",
      ),
    ).toEqual([
      { kind: "p", lines: ["Allergy nuts"] },
      { kind: "p", lines: ["Line a", "Line b"] },
      { kind: "ul", items: ["pen", "card"] },
      { kind: "ol", items: ["call"] },
    ]);
  });

  it("text that only mentions < and > is not mistaken for HTML", () => {
    expect(flagTextBlocks("Score < 5 or > 9")).toEqual([
      { kind: "p", lines: ["Score < 5 or > 9"] },
    ]);
  });

  it("nothing but whitespace: nothing to draw", () => {
    expect(flagTextBlocks("  \n \n")).toEqual([]);
  });
});
