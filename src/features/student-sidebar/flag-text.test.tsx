/* A flag's text, read as Markdown (or an editor's rich text) by Mzizi's
   markdown-renderer and drawn as elements (made-up text only). The cases are
   the ones the extension's own renderer was held to; they now hold the Mzizi
   component as FlagText uses it (links="https", from="auto", headingBase=4). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FlagText } from "./FlagText";

/** The flag's text, rendered, as the root element FlagText draws. */
function draw(text: string): HTMLElement {
  const html = renderToStaticMarkup(<FlagText text={text} />);
  const root = new DOMParser().parseFromString(html, "text/html").body
    .firstElementChild as HTMLElement;
  expect(root.className).toContain("tee-sb-flag-text");
  return root;
}

/** Each child element as tag + text, the shape a reader sees. */
const shape = (el: Element) =>
  [...el.children].map((c) => `${c.tagName.toLowerCase()}:${c.textContent}`);

describe("FlagText: blocks", () => {
  it("one line: one paragraph", () => {
    expect(shape(draw("Sits at the front."))).toEqual(["p:Sits at the front."]);
  });

  it("line breaks are kept, blank lines start a new paragraph", () => {
    const root = draw("First line\r\nSecond line\n\n  \nNew paragraph");
    expect(shape(root)).toEqual(["p:First lineSecond line", "p:New paragraph"]);
    expect(root.querySelectorAll("p:first-child br")).toHaveLength(1);
  });

  it("headings (under the sidebar's own), bulleted and numbered lists", () => {
    const root = draw(
      "## Plan\n- water bottle\n* extra time\n1. step one\n2) step two\nAfter",
    );
    expect(shape(root)).toEqual([
      "h5:Plan",
      "ul:water bottleextra time",
      "ol:step onestep two",
      "p:After",
    ]);
    expect(root.querySelectorAll("ul > li")).toHaveLength(2);
    expect(root.querySelectorAll("ol > li")).toHaveLength(2);
  });

  it("rich text: paragraphs, breaks, marks, list items wrapped in paragraphs", () => {
    const root = draw(
      "<p>Allergy <strong>nuts</strong></p><p>Line a<br>Line b</p><ul><li><p>pen</p></li><li><p>card</p></li></ul><ol><li>call</li></ol><script>x()</script>",
    );
    expect(shape(root)).toEqual([
      "p:Allergy nuts",
      "p:Line aLine b",
      "ul:pencard",
      "ol:call",
    ]);
    expect(root.querySelector("p strong")?.textContent).toBe("nuts");
    expect(root.querySelectorAll("p br")).toHaveLength(1);
    expect(root.querySelector("script")).toBeNull();
  });

  it("text that only mentions < and > is not mistaken for HTML", () => {
    expect(shape(draw("Score < 5 or > 9"))).toEqual(["p:Score < 5 or > 9"]);
  });

  it("raw HTML that is not rich text stays text, never markup", () => {
    const root = draw("<img src=x onerror=alert(1)>");
    expect(shape(root)).toEqual(["p:<img src=x onerror=alert(1)>"]);
    expect(root.querySelector("img")).toBeNull();
  });

  it("nothing but whitespace: nothing to draw", () => {
    expect(draw("  \n \n").children).toHaveLength(0);
  });
});

describe("FlagText: inlines", () => {
  it("bold, italic, code", () => {
    const p = draw(
      "**Epi-pen** in *bag*, code `B12`, _quiet_",
    ).firstElementChild!;
    expect(p.textContent).toBe("Epi-pen in bag, code B12, quiet");
    expect(
      [...p.children].map((c) => `${c.tagName.toLowerCase()}:${c.textContent}`),
    ).toEqual(["strong:Epi-pen", "em:bag", "code:B12", "em:quiet"]);
  });

  it("https links are links; any other link keeps its words, not its address", () => {
    const p = draw(
      "[plan](https://example.org/p) and [x](javascript:alert`1`) and [y](http://plain.example) and [z](/relative) and [c](https://bank.example@evil.example)",
    ).firstElementChild!;
    expect(p.textContent).toBe("plan and x and y and z and c");
    const links = p.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toBe("https://example.org/p");
    expect(links[0]!.getAttribute("target")).toBe("_blank");
    expect(links[0]!.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("unclosed marks and snake_case stay text", () => {
    const p = draw("2 * 3 and file_name_here and **open").firstElementChild!;
    expect(p.textContent).toBe("2 * 3 and file_name_here and **open");
    expect(p.children).toHaveLength(0);
  });
});

describe("FlagText: lists as they were written", () => {
  it("a numbered list keeps its numbers across blank lines, and its start", () => {
    const one = draw("1. a\n\n2. b");
    expect(shape(one)).toEqual(["ol:ab"]);
    expect(one.querySelector("ol")!.hasAttribute("start")).toBe(false);
    expect(
      draw("5. Called parent").querySelector("ol")!.getAttribute("start"),
    ).toBe("5");
  });

  it("an indented item is a list of its own under the item above", () => {
    const root = draw("- Parent\n  - child1\n  - child2\n- Next");
    expect(root.querySelectorAll(":scope > ul > li")).toHaveLength(2);
    expect(
      [...root.querySelectorAll(":scope > ul > li:first-child > ul > li")].map(
        (l) => l.textContent,
      ),
    ).toEqual(["child1", "child2"]);
  });

  it("rich text: nested lists stay nested, <ol start> is kept", () => {
    const root = draw(
      '<ul><li>Parent<ul><li>child1</li><li>child2</li></ul></li></ul><ol start="3"><li>c</li><li>d</li></ol>',
    );
    expect(
      [...root.querySelectorAll(":scope > ul > li > ul > li")].map(
        (l) => l.textContent,
      ),
    ).toEqual(["child1", "child2"]);
    expect(root.querySelector(":scope > ol")!.getAttribute("start")).toBe("3");
  });

  it("rich text: a link with no usable address keeps its words only", () => {
    const root = draw(
      '<p>Ask <a>Ms Moyo</a> or <a href="https://x.org/a b">doc</a> today</p>',
    );
    expect(shape(root)).toEqual(["p:Ask Ms Moyo or doc today"]);
    expect(root.querySelector("a")).toBeNull();
  });
});

describe("FlagText: deeper and mixed nesting", () => {
  it("nothing is lost when an item gets a second list, of either kind", () => {
    const a = draw("- a\n    - b\n  - c");
    expect(
      [...a.querySelectorAll(":scope > ul > li > ul")].map(
        (l) => l.textContent,
      ),
    ).toEqual(["b", "c"]);
    const b = draw("- a\n  - b\n  1. c");
    expect(
      [...b.querySelectorAll(":scope > ul > li > *")].map(
        (l) => `${l.tagName.toLowerCase()}:${l.textContent}`,
      ),
    ).toEqual(["ul:b", "ol:c"]);
  });
});

describe("FlagText: long lines", () => {
  it("a heading with a long run of spaces is read at once, as before", () => {
    const pad = " \t".repeat(50_000);
    const started = performance.now();
    const root = draw(`# a${pad}x`);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(shape(root)).toEqual([`h4:a${pad}x`]);
  });

  it("closing #s: dropped after a space, kept otherwise, kept alone", () => {
    expect(shape(draw("## Plan ##"))).toEqual(["h5:Plan"]);
    expect(shape(draw("## Plan#"))).toEqual(["h5:Plan#"]);
    expect(shape(draw("#\t\t #"))).toEqual(["h4:#"]);
    expect(shape(draw("#nospace"))).toEqual(["p:#nospace"]);
  });
});
