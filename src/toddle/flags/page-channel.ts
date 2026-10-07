/**
 * The flags feature's private channel to its page half, src/page-world/flags-page.js
 * (this file: the ISOLATED world).
 *
 * A canvas grid (glide-data-grid: the gradebook) draws a student cell's
 * flag icons from the cell's data, asked for synchronously in Toddle's own
 * world, and a canvas cannot be covered. So while flags are concealed, the
 * page half hands the grid a copy of each student cell with its flag icons
 * emptied. That transform is all it does. Everything else is decided here:
 * whether flags are concealed, whose row a reveal keeps as Toddle drew it,
 * and when the grid is repainted, how often, and for how long.
 *
 * The channel is a MessageChannel made at document_start (`handOver`, from
 * build/content/start.js). The page half's end goes to it in an event
 * dispatched synchronously, before any of Toddle's scripts run; this
 * world's end is kept, as an own read-only property, for
 * build/content/toddle.js. Nothing is posted on the window: no secret, no
 * student id, nothing a listening page script could read or replay.
 *
 * What is said, plain objects only:
 *  - to the page half: `{ t: "state", hidden, reveal }`, where `hidden` is
 *    exactly true or false and `reveal` is a student id or null; and
 *    `{ t: "repaint", seq }`;
 *  - from it: `{ t: "painted", seq, ok }`, whether the grid took a repaint.
 */

/** The event that hands the page half its end (src/page-world/flags-page.js). */
export const PORT_EVENT = "tee-flags-port";

declare global {
  interface Window {
    /** build/content/start.js: this world's end of the flags channel. */
    __TEE_FLAGS_PORT__?: unknown;
  }
}

/** Is flags' page-origin copy anything but exactly "shown"? Then concealed
    (fails closed: no copy, an old one, or storage refused). Pure. */
export function concealedAtStart(copy: string | null): boolean {
  return copy !== "0";
}

/**
 * At document_start, in the isolated world, after src/page-world/flags-page.js (the
 * manifest lists it earlier) and before Toddle's scripts: make the channel,
 * hand the page half its end, keep this world's. The page half is told at
 * once what the page's copy of the choice says, so a canvas is concealed,
 * or shown, as last chosen before anything paints; the flags feature says
 * what is stored once it has read it.
 */
export function handOver(copy: string | null): MessagePort | null {
  try {
    const channel = new MessageChannel();
    Object.defineProperty(window, "__TEE_FLAGS_PORT__", {
      value: channel.port1,
    });
    window.dispatchEvent(
      new MessageEvent(PORT_EVENT, { ports: [channel.port2] }),
    );
    channel.port1.postMessage({
      t: "state",
      hidden: concealedAtStart(copy),
      reveal: null,
    });
    return channel.port1;
  } catch {
    return null;
  }
}

/** This world's end, kept by handOver(). A window property that is not a
    real MessagePort (an element with that id on Toddle's page, made a
    property by DOM clobbering) is no port. */
export function keptPort(): MessagePort | null {
  const p = window.__TEE_FLAGS_PORT__;
  return p instanceof MessagePort ? p : null;
}

/** A reveal the page half may act on: a Toddle student id, else none. Pure. */
export function revealId(id: unknown): string | null {
  return typeof id === "string" && /^\d{1,30}$/.test(id) ? id : null;
}

/* When the grid is repainted: at once, then again while it does not take
   it (a grid that has only just mounted may not be ready), for about six
   seconds; and once more 300 ms after the first that lands, in case it
   landed mid-render. Without the retries, flags could stay on a gradebook
   that loaded slowly. */
export const RETRY_MS = [0, 300, 800, 1500, 3000, 6000];
export const NUDGE_MS = 300;

export interface CanvasFlags {
  /** The state in force. `reason` "grid": a canvas grid has just appeared,
      so it is repainted even though nothing changed. */
  tell(concealing: boolean, reason: string, reveal?: string | null): void;
}

/** The flags feature's side of the channel. No port: nothing is said. */
export function canvasFlags(
  port: MessagePort | null = keptPort(),
  timers: {
    set: (fn: () => void, ms: number) => unknown;
  } = { set: (fn, ms) => setTimeout(fn, ms) },
): CanvasFlags {
  let last: { hidden: boolean; reveal: string | null } | null = null;
  let seq = 0;
  let attempt = 0;
  const post = (m: Record<string, unknown>) => {
    try {
      port?.postMessage(m);
    } catch {
      /* no page half to tell */
    }
  };
  const repaint = () => post({ t: "repaint", seq });
  if (port)
    port.onmessage = (ev: MessageEvent) => {
      const d: unknown = ev.data;
      if (!d || typeof d !== "object") return;
      const m = d as { t?: unknown; seq?: unknown; ok?: unknown };
      /* only the newest change's repaints count */
      if (m.t !== "painted" || m.seq !== seq) return;
      const mine = seq;
      if (m.ok === true) {
        attempt = RETRY_MS.length;
        timers.set(() => {
          if (mine === seq) post({ t: "repaint", seq: -1 });
        }, NUDGE_MS);
        return;
      }
      if (++attempt >= RETRY_MS.length) return;
      timers.set(
        () => {
          if (mine === seq) repaint();
        },
        RETRY_MS[attempt]! - RETRY_MS[attempt - 1]!,
      );
    };
  return {
    tell(concealing, reason, reveal = null) {
      const next = {
        hidden: concealing === true,
        reveal: concealing === true ? revealId(reveal) : null,
      };
      const changed =
        !last || last.hidden !== next.hidden || last.reveal !== next.reveal;
      last = next;
      post({ t: "state", hidden: next.hidden, reveal: next.reveal });
      if (!changed && !(reason === "grid" && next.hidden)) return;
      seq++;
      attempt = 0;
      repaint();
    },
  };
}
