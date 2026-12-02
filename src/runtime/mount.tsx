/**
 * N7 shell, on a Toddle page: one mount per feature.
 *
 * Each feature renders into its own shadow root on a host element marked
 * data-tee-feature="<id>". The shadow root keeps Toddle's CSS and ours apart
 * in both directions, and it is CLOSED: a script on Toddle's page gets null
 * from host.shadowRoot and cannot reach in. Custom properties still inherit
 * into it, which is how components read Toddle's live tokens (tokens/
 * toddle.css).
 *
 * Every feature sits inside Mzizi's SectionErrorBoundary: a feature that
 * throws shows its own small error, logs it locally, and leaves Toddle and
 * every other feature untouched. Failure in one part never breaks the whole.
 */
import { StrictMode, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";

import { SectionErrorBoundary } from "@/components/section-error-boundary";
import type { FeatureDefinition } from "@/features/define";
import { log } from "@/lib/observability";

import { hostTokens, shadowSafe } from "./shadow-css";

/* Closed: a script on Toddle's page gets null from host.shadowRoot. The
   end-to-end suite's build alone opens it (e2e/harness.mjs replaces this one
   value in its copy), so its checks can look inside; test/security.test.mjs
   holds the source to "closed". */
const SHADOW_MODE: ShadowRootMode = "closed";

export interface MountOptions {
  /** Where the host element goes. Default: the end of document.body. */
  parent?: Element;
  /** Insert before this child of `parent` instead of appending. */
  before?: Node | null;
  /** The compiled stylesheet (tokens/toddle.css and Tailwind), as text. */
  css: string;
  /** Inline style for the host element: how it sits in Toddle's layout
      (for one button in a row of Toddle's, display:flex). */
  hostStyle?: string;
  /** Inline in a line of Toddle's text (a name beside a class): the host
      is display:inline and the root container adds no box of its own. */
  inline?: boolean;
}

export interface Mounted {
  readonly host: HTMLElement;
  /** The closed shadow root: only the extension holds it. */
  readonly root: ShadowRoot;
  unmount(): void;
}

/* One parsed sheet per stylesheet text, shared by every shadow root that
   adopts it: a feature that mounts once per row (teacher names, the
   Attendance dashboard's lines) does not parse the whole stylesheet once
   per row. */
const sheets = new Map<string, CSSStyleSheet>();

function adoptCss(root: ShadowRoot, css: string) {
  /* Constructable stylesheets where there are some (every Chrome the
     extension runs on); a <style> element anywhere else (jsdom). */
  if ("adoptedStyleSheets" in root && typeof CSSStyleSheet === "function") {
    try {
      let sheet = sheets.get(css);
      if (!sheet) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        sheets.set(css, sheet);
      }
      root.adoptedStyleSheets = [sheet];
      return;
    } catch {
      /* fall through */
    }
  }
  const style = document.createElement("style");
  style.textContent = css;
  root.appendChild(style);
}

/* The host on Toddle's page and its closed shadow root, with the shared
   stylesheet: the one place a shadow root is made. */
function shadowHost(
  feature: FeatureDefinition,
  tag: "div" | "span",
  {
    parent = document.body,
    before = null,
    css,
    hostStyle,
    inline,
  }: MountOptions,
): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement(tag);
  host.setAttribute("data-tee-feature", feature.id);
  if (inline) host.setAttribute("style", "display:inline");
  else if (hostStyle) host.setAttribute("style", hostStyle);
  parent.insertBefore(host, before);
  const root = host.attachShadow({ mode: SHADOW_MODE });
  adoptCss(root, shadowSafe(hostTokens(css)));
  return { host, root };
}

export function mountFeature(
  feature: FeatureDefinition,
  Component: ComponentType,
  {
    parent = document.body,
    before = null,
    css,
    hostStyle,
    inline,
  }: MountOptions,
): Mounted {
  const { host, root } = shadowHost(feature, "div", {
    parent,
    before,
    css,
    hostStyle,
    inline,
  });
  const container = document.createElement(inline ? "span" : "div");
  if (inline) container.setAttribute("style", "display:contents");
  root.appendChild(container);

  const reactRoot: Root = createRoot(container);
  reactRoot.render(
    <StrictMode>
      <SectionErrorBoundary section={feature.title}>
        <Component />
      </SectionErrorBoundary>
    </StrictMode>,
  );
  log.debug("mounted", { module: feature.id });

  let mounted = true;
  return {
    host,
    root,
    unmount() {
      if (!mounted) return;
      mounted = false;
      reactRoot.unmount();
      host.remove();
      log.debug("unmounted", { module: feature.id });
    },
  };
}

/** A mount with no React in it: a host and its closed shadow root (the same
    mode and the same shared stylesheet as mountFeature), and an element in
    it that the caller fills with text nodes only. For a feature that
    mounts many times over (a cell per row on a list of thousands), where a
    React root per mount would be too slow. */
export interface StaticMount {
  readonly host: HTMLElement;
  /** The element inside the closed shadow root. */
  readonly body: HTMLElement;
  unmount(): void;
}

export function mountStatic(
  feature: FeatureDefinition,
  {
    parent = document.body,
    before = null,
    css,
    hostStyle,
    inline,
  }: MountOptions,
): StaticMount {
  const { host, root } = shadowHost(feature, inline ? "span" : "div", {
    parent,
    before,
    css,
    hostStyle,
    inline,
  });
  const body = document.createElement(inline ? "span" : "div");
  root.appendChild(body);
  return {
    host,
    body,
    unmount() {
      host.remove();
    },
  };
}
