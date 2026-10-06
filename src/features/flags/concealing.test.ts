// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  CONCEAL,
  CONCEAL_FILTER,
  CONCEAL_OPACITY,
  FLAG_SELECTORS,
  HTML_CLASS,
  LS_KEY,
  OLD_LS_KEY,
  concealRules,
  concealedFrom,
  concealingNow,
} from "./concealing";
import { MARK_ATTR, newToken, revealRule, revealable } from "./reveal";

const flagsCss = () =>
  readFileSync(new URL("../../content/flags.css", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");

describe("flag visibility", () => {
  it("true conceals and false shows; nothing stored is shown only once this install's default is set", () => {
    expect(concealedFrom(true)).toBe(true);
    expect(concealedFrom(true, "shown")).toBe(true);
    expect(concealedFrom(false)).toBe(false);
    expect(concealedFrom(false, undefined)).toBe(false);
    /* the default in place: absent or anything else is shown */
    for (const v of [undefined, null, "true", 1, {}])
      expect(concealedFrom(v, "shown")).toBe(false);
    /* before the worker has written it (a tab restored on the update's
       first start): concealed, never a flash of what a teacher had covered */
    for (const d of [undefined, null, "", "concealed", true])
      expect(concealedFrom(undefined, d)).toBe(true);
  });

  it("the master switch off conceals nothing, whatever the choice", () => {
    expect(concealingNow({ concealed: true, extensionOn: true })).toBe(true);
    expect(concealingNow({ concealed: true, extensionOn: false })).toBe(false);
    expect(concealingNow({ concealed: false, extensionOn: true })).toBe(false);
  });

  it("an update keeps a teacher's choice: the storage key and the page mirror keep their names", () => {
    /* `true` under gbxHideFlags meant "hide", then "blur": now "conceal" */
    expect(LS_KEY).toBe("tee-blur-flags");
    expect(OLD_LS_KEY).toBe("gbx-hide-flags");
    /* read at document_start by the isolated world's start script */
    expect(
      readFileSync(new URL("../../content/start.ts", import.meta.url), "utf8"),
    ).toMatch(/getItem\(LS_KEY\)[\s\S]*concealedAtStart\(copy\)/);
  });
});

describe("concealed flags", () => {
  it("show no colour, nothing readable, and nothing to point at", () => {
    /* grey first (no hue), flattened to one grey, then smeared, and faint */
    expect(CONCEAL_FILTER).toBe("grayscale(1) contrast(0) blur(8px)");
    expect(Number(CONCEAL_OPACITY)).toBeLessThanOrEqual(0.4);
    expect(CONCEAL).toContain(`filter:${CONCEAL_FILTER}!important`);
    expect(CONCEAL).toContain(`opacity:${CONCEAL_OPACITY}!important`);
    expect(CONCEAL).toContain("pointer-events:none!important");
    /* nothing to Tab to or press either: Toddle's own detail never opens */
    expect(CONCEAL).toContain("interactivity:inert!important");
    expect(flagsCss()).toContain("interactivity: inert !important;");
  });

  it("every flag is concealed under the class on <html>, and nothing brings one back: no hover, focus or click", () => {
    const rules = concealRules();
    for (const sel of FLAG_SELECTORS)
      expect(rules).toContain(`html.${HTML_CLASS} ${sel}`);
    expect(rules).toMatch(/\{filter:grayscale\(1\) contrast\(0\) blur\(8px\)/);
    const fromCss = flagsCss()
      .split("}")
      .filter((r) => /StudentAlert|tee-conceal-flags/.test(r));
    for (const text of [rules, ...fromCss]) {
      expect(text).not.toMatch(/:hover|:focus|:active|tee-flags-revealed/);
      expect(text).not.toMatch(/StudentAlertsWrapper/);
    }
  });

  it("nothing of Toddle's is hidden or moved: no display:none, no visibility, no size, here or in src/content/flags.css", () => {
    const css = flagsCss();
    const flagRules = css.split("}").filter((r) => /StudentAlert/.test(r));
    expect(flagRules.length).toBe(1);
    for (const text of [concealRules(), ...flagRules]) {
      expect(text).not.toMatch(/display\s*:/);
      expect(text).not.toMatch(/visibility\s*:/);
      expect(text).not.toMatch(
        /(^|[^-])(width|height|margin|padding|position)\s*:/,
      );
      expect(text).not.toMatch(/gbx-hide-flags|tee-blur-flags/);
    }
    /* src/content/flags.css (injected before the page draws) has the same rules */
    for (const sel of FLAG_SELECTORS)
      expect(css).toContain(`html.${HTML_CLASS} ${sel}`);
    expect(css).toMatch(
      /filter: grayscale\(1\) contrast\(0\) blur\(8px\) !important; opacity: 0\.35 !important; pointer-events: none !important;/,
    );
  });

  it("the sidebar's own concealed list looks the same", () => {
    const css = readFileSync(
      new URL("../student-sidebar/sidebar.css", import.meta.url),
      "utf8",
    ).replace(/\s+/g, " ");
    expect(css).toContain(
      `.tee-sb-flaglist.tee-sb-concealed .tee-sb-flag { filter: ${CONCEAL_FILTER}; opacity: ${CONCEAL_OPACITY}; pointer-events: none;`,
    );
    expect(css).not.toMatch(/tee-sb-concealed[^{]*:(hover|focus)/);
  });
});

describe("the one reveal", () => {
  it("uncovers only the flags marked with this reveal's token", () => {
    const token = newToken();
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect(newToken()).not.toBe(token);
    const rule = revealRule(token);
    for (const sel of FLAG_SELECTORS)
      expect(rule).toContain(
        `html.${HTML_CLASS} ${sel}[${MARK_ATTR}="${token}"]`,
      );
    expect(rule).toMatch(/\{filter:none!important;opacity:1!important;/);
    /* anything but a token makes no rule: nothing a page writes can match */
    for (const bad of [
      "",
      "8001",
      'x"],html{',
      token.toUpperCase(),
      token + "0",
    ])
      expect(revealRule(bad)).toBe("");
  });

  it("only a student's numeric id can be revealed", () => {
    expect(revealable("8001")).toBe(true);
    for (const bad of [null, "", "x", "1 2", 8001, "8001]"])
      expect(revealable(bad)).toBe(false);
  });
});
