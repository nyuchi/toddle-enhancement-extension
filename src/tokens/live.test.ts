// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { onCheck, resetRecorder, type Check } from "@/toddle/compat/record";

import {
  LIVE_TOKENS,
  adoptLiveTokens,
  checkToken,
  liveRule,
  readLive,
} from "./live";

afterEach(() => {
  resetRecorder();
  document.getElementById("tee-live-tokens")?.remove();
  document.documentElement.removeAttribute("style");
});

describe("Toddle's live tokens: adopted only when they check out", () => {
  it("colours, sizes in range, weights and shadows; nothing else", () => {
    expect(checkToken("colour", "rgb(111, 111, 111)")).toBe(
      "rgb(111, 111, 111)",
    );
    expect(checkToken("colour", "#d63a3f")).toBe("#d63a3f");
    expect(checkToken("colour", "rgb(0 0 0 / 0.8)")).toBe("rgb(0 0 0 / 0.8)");
    expect(checkToken("colour", "red;}body{display:none")).toBe(null);
    expect(checkToken("colour", "url(https://evil.example/x)")).toBe(null);
    expect(checkToken("colour", "var(--x)")).toBe(null);
    expect(checkToken("space", "8px")).toBe("8px");
    expect(checkToken("space", "999px")).toBe(null);
    expect(checkToken("space", "8rem")).toBe(null);
    expect(checkToken("font", "4px")).toBe(null);
    expect(checkToken("width", "2px")).toBe("2px");
    expect(checkToken("weight", "600")).toBe("600");
    expect(checkToken("weight", "bold")).toBe(null);
    expect(checkToken("shadow", "-4px 0 16px rgb(0 0 0 / 0.12)")).toBe(
      "-4px 0 16px rgb(0 0 0 / 0.12)",
    );
    expect(checkToken("shadow", "0 0 0 red")).toBe(null);
    expect(checkToken("shadow", "-4px 0px 16px rgb(0 0 0 / 0.12)")).toBe(
      "-4px 0px 16px rgb(0 0 0 / 0.12)",
    );
  });

  it("each token on its own: present and valid adopted, the rest left to ours", () => {
    const page: Record<string, string> = {
      "--text-secondary": " rgb(111, 111, 111)",
      "--space-8": "8px",
      "--text-primary": "javascript:alert(1)",
    };
    const r = readLive((n) => page[n] ?? "");
    expect(r.adopted).toEqual({
      "text-secondary": "rgb(111, 111, 111)",
      "space-8": "8px",
    });
    expect(r.invalid).toEqual(["text-primary"]);
    expect(r.missing.length).toBe(Object.keys(LIVE_TOKENS).length - 3);
    expect(liveRule(r.adopted)).toBe(
      ":root{--tee-live-text-secondary:rgb(111, 111, 111);--tee-live-space-8:8px}",
    );
    /* a value that did not check out never reaches the rule */
    expect(liveRule({ "text-primary": "red}*{x:y" })).toBe("");
    expect(liveRule({ "not-a-token": "8px" })).toBe("");
  });

  it("on a page: one rule of ours, and the panel told what was adopted and what was not", () => {
    const seen: [string, Check][] = [];
    onCheck((id, c) => seen.push([id, c]));
    document.documentElement.style.setProperty(
      "--text-secondary",
      "rgb(111, 111, 111)",
    );
    document.documentElement.style.setProperty("--space-8", "9999px");
    adoptLiveTokens(document, false);
    expect(document.getElementById("tee-live-tokens")?.textContent).toBe(
      ":root{--tee-live-text-secondary:rgb(111, 111, 111)}",
    );
    expect(seen[0]![0]).toBe("look.style.tokens");
    expect(seen[0]![1].s).toBe("changed");
    expect(seen[0]![1].shape).toMatchObject({
      adopted: 1,
      invalid: ["space-<digits>"],
    });
  });

  it("nothing of Toddle's: nothing adopted, ours stand, and the contract is missing", () => {
    const seen: Check[] = [];
    onCheck((_id, c) => seen.push(c));
    adoptLiveTokens(document, false);
    expect(document.getElementById("tee-live-tokens")).toBe(null);
    expect(seen[0]!.s).toBe("missing");
  });
});
