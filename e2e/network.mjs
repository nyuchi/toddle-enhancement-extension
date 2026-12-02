/**
 * End to end, the closed loop at runtime: every request the browser made
 * went to Toddle, apart from the menu's feedback post and the background
 * worker's fetch of the signed revocation list.
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { ORIGIN } from "./toddle.mjs";
import {
  MENU,
  check,
  begin,
  requests,
  FEEDBACK_URL,
  SIGNUP_URL,
  outsideToddle,
  open,
} from "./harness.mjs";

/** Closed loop */
export async function closedLoop({ ctx, id }) {
  /* ---- the closed loop, at runtime ---- */
  begin("Closed loop");
  {
    const p = await open(ctx, "/platform/1/courses");
    await p.waitForSelector(".tee-primary-teacher");
    /* A page script, with its own channel, asking for anything else: told
       no, on its own channel. */
    const reply = await p.evaluate(
      () =>
        new Promise((res) => {
          const ch = new MessageChannel();
          ch.port1.onmessage = (e) => res(e.data);
          window.postMessage(
            {
              source: "GBX_CONTENT",
              type: "GBX_QUERY",
              id: "evil-1",
              opName: "x",
              query: "query x { viewer { email } }",
              variables: {},
            },
            location.origin,
            [ch.port2],
          );
          setTimeout(() => res("no reply"), 3000);
        }),
    );
    check(
      "🔍 a page script asking the hook for any other query is refused",
      reply && reply.error === "not-allowed",
      reply,
    );
    /* The extension's own answers are never broadcast: a page script
       listening on window while the sidebar loads a student hears none.
       (The roster is the extension's own, in its isolated world: there is
       none in Toddle's page to call.) */
    const sb = await open(ctx, "/platform/1/attendance");
    const ALEX_AVATAR = '[aria-label="Show profile details for Moyo, Alex"]';
    await sb.waitForSelector(ALEX_AVATAR);
    await sb.evaluate(() => {
      window.__overheard = 0;
      window.addEventListener("message", (e) => {
        if (e.origin !== window.location.origin) return;
        if (e.data && /RESULT|ANSWER/.test(String(e.data.type)))
          window.__overheard++;
      });
    });
    await sb.click(ALEX_AVATAR);
    await sb
      .waitForSelector(".tee-sb-panel", { timeout: 8000 })
      .catch(() => {});
    await sb.waitForTimeout(2000);
    const overheard = await sb.evaluate(() => ({
      heard: window.__overheard,
      roster: typeof window.TEE_ROSTER,
    }));
    await sb.close();
    check(
      "🔍 a page script hears none of the extension's query answers, and there is no roster in Toddle's page to call",
      overheard.heard === 0 && overheard.roster === "undefined",
      overheard,
    );
    const roster = await p.evaluate(
      () =>
        new Promise((res) => {
          window.addEventListener("message", (e) => {
            if (e.origin !== window.location.origin) return;
            if (e.data && e.data.source === "TEE_ROSTER_RESULT")
              res("answered");
          });
          window.postMessage(
            {
              source: "TEE_ROSTER",
              type: "studentRoster",
              id: "evil-2",
              args: ["8001"],
            },
            location.origin,
          );
          setTimeout(() => res("silent"), 1500);
        }),
    );
    check("🔍 the roster answers no messages", roster === "silent", roster);
    const popupUrl = `chrome-extension://${id}/${MENU}`;
    const outside = outsideToddle(requests, popupUrl);
    const feedbackPosts = requests.filter((r) => r.url === FEEDBACK_URL);
    const signupPosts = requests.filter((r) => r.url === SIGNUP_URL);
    check(
      `every request (${requests.length}) went to Toddle, but the one feedback post from the menu and the one sign-up from the settings page`,
      outside.length === 0 &&
        feedbackPosts.length === 1 &&
        signupPosts.length === 1,
      { outside, feedbackPosts, signupPosts },
    );
    /* The check above must still catch what it exists to catch. */
    const caught = outsideToddle(
      [
        { url: "https://evil.example/x", method: "GET", from: popupUrl },
        { url: "https://formspree.io/f/other", method: "POST", from: popupUrl },
        { url: FEEDBACK_URL, method: "POST", from: ORIGIN + "/platform/1" },
        { url: FEEDBACK_URL, method: "GET", from: popupUrl },
        { url: "https://web.toddleapp.com/x", method: "GET", from: popupUrl },
        { url: FEEDBACK_URL, method: "POST", from: popupUrl },
        {
          url: "mailto:a@school.example?body=grades",
          method: "GET",
          from: ORIGIN + "/platform/1",
        },
        { url: "mailto:a@school.example", method: "GET", from: ORIGIN },
        /* the sign-up: from a Toddle page, or from the menu, fails; from
           the settings page, passes */
        { url: SIGNUP_URL, method: "POST", from: ORIGIN + "/platform/1" },
        { url: SIGNUP_URL, method: "POST", from: popupUrl },
        {
          url: SIGNUP_URL,
          method: "POST",
          from: `chrome-extension://${id}/build/src/pages/options.html#about/stay`,
        },
      ],
      popupUrl,
    );
    check(
      "🔍 an unexpected host, another Formspree form, either form posted from a Toddle page, the sign-up posted from the menu, or a mailto: carrying a body would fail the run",
      caught.length === 7,
      caught,
    );
    await p.close();
  }
}
