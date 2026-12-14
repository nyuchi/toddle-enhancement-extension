/**
 * End to end, Toddle compatibility: the stand-in Toddle changes how it keys
 * its gradebook header (?gbkeys=props: new keys, the ids still in the
 * cells' props; ?gbkeys=opaque: nothing to read them from) and sets one of
 * its design tokens to something that is not a colour (?tokens=broken).
 * The gradebook recovers or pauses cleanly, the About page's panel shows
 * it, Copy report holds the masked new key format and no student data, and
 * a report is sent through the feedback form only when the teacher asks
 * or has opted in: exactly one, with the opt-in, from an extension page.
 *
 * Never against live Toddle: the stand-in only (e2e/toddle.mjs).
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { assignments, students } from "./toddle.mjs";
import {
  FEEDBACK_URL,
  MENU,
  OPTIONS,
  begin,
  check,
  gatewayTrouble,
  open,
  outsideToddle,
  requests,
  shot,
} from "./harness.mjs";

const COMPAT_TOPIC = "Toddle compatibility report";

/* Everything about a person or a mark in the stand-in, as a report must
   never carry it. */
function studentData() {
  const out = [];
  for (const s of Object.values(students)) {
    for (const k of ["firstName", "lastName", "email", "id", "sourceId"])
      if (typeof s[k] === "string" && s[k].length > 1) out.push(s[k]);
  }
  for (const a of assignments) out.push(a.id, a.title);
  return [...new Set(out)];
}

/* The panel's levels, by feature. */
const levels = (p) =>
  p.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("#compat-features [data-level]")].map(
        (li) => [li.id.replace("compat-", ""), li.getAttribute("data-level")],
      ),
    ),
  );

async function panel(ctx, id) {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${id}/${OPTIONS}#compatibility`);
  await p.waitForSelector("#compat-features [data-level]");
  return p;
}

/* Until the panel shows `level` for `feature` (the record is written a
   moment after the check). */
async function levelUntil(p, feature, level, ms = 6000) {
  const end = Date.now() + ms;
  let now = await levels(p);
  while (now[feature] !== level && Date.now() < end) {
    await p.waitForTimeout(150);
    now = await levels(p);
  }
  return now;
}

/* The gradebook's own UI on the stand-in's gradebook page. */
const ours = (p) =>
  p.evaluate(() => ({
    bar: document.querySelectorAll(".gbx-bar-host").length,
    toggles: document.querySelectorAll(".gbx-arrow-host").length,
    headerCells: document.querySelectorAll("th.gbx-th").length,
    labels: document.querySelectorAll("[data-gbx-aid],[data-gbx-col]").length,
    style: !!document.getElementById("gbx-grid-style"),
  }));

/** Toddle compatibility */
export async function toddleChanged({ ctx, id }) {
  begin("Toddle compatibility: a changed Toddle, reported, never data");
  const from = requests.length;
  const posts = [];
  await ctx.route("https://formspree.io/**", (route) => {
    const r = route.request();
    posts.push({ url: r.url(), method: r.method(), body: r.postData() || "" });
    return route.fulfill({
      status: 200,
      headers: {
        "access-control-allow-origin": "*",
        "content-type": "application/json",
      },
      body: JSON.stringify({ ok: true }),
    });
  });
  const fields = (post) =>
    Object.fromEntries(
      [...post.body.matchAll(/name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n--/g)].map(
        (m) => [m[1], m[2]],
      ),
    );
  try {
    /* ---- Toddle as it is: green ---- */
    {
      const g = await open(ctx, "/platform/1/gradebook/assessments");
      await g.waitForSelector(".gbx-arrow", { timeout: 8000 });
      const opts = await panel(ctx, id);
      const now = await levelUntil(opts, "gradebook", "green");
      check(
        "Toddle as the extension knows it: the gradebook is green in the panel",
        now.gradebook === "green",
        now,
      );
      await opts.close();
      await g.close();
    }

    /* ---- new keys, the ids still in the props: recovered, amber ---- */
    {
      const g = await open(
        ctx,
        "/platform/1/gradebook/assessments?gbkeys=props",
      );
      const arrows = await g
        .waitForSelector(".gbx-arrow", { timeout: 8000 })
        .then(() => true)
        .catch(() => false);
      const o = await ours(g);
      check(
        "new header keys, the ids still in the cells' props: the toggles still appear (read from the props, exact ids only)",
        arrows && o.toggles === 7 && o.bar === 1,
        o,
      );
      const opts = await panel(ctx, id);
      const now = await levelUntil(opts, "gradebook", "amber");
      check(
        "…and the panel says the gradebook works, but Toddle changed something (amber)",
        now.gradebook === "amber",
        now,
      );
      await opts.close();
      await g.close();
    }

    /* ---- nothing to read the ids from: paused, red ---- */
    let opts;
    {
      const g = await open(
        ctx,
        "/platform/1/gradebook/assessments?gbkeys=opaque",
      );
      await g.waitForSelector('table[class*="headerTable"] th');
      await g.waitForTimeout(2500);
      const o = await ours(g);
      check(
        "new header keys and no ids anywhere: the gradebook pauses cleanly (no toolbar, no toggles, no header cells, no rules of ours)",
        o.bar === 0 && o.toggles === 0 && o.headerCells === 0 && !o.style,
        o,
      );
      check(
        "…and Toddle's own header is untouched",
        await g.evaluate(
          () =>
            document.querySelectorAll('table[class*="headerTable"] th').length >
              4 &&
            !document.querySelector(
              'table[class*="headerTable"] [data-tee-feature]',
            ),
        ),
      );
      await shot(g, "compat-gradebook-paused");
      opts = await panel(ctx, id);
      const now = await levelUntil(opts, "gradebook", "red");
      check(
        "the panel shows the gradebook red (paused: Toddle changed), with when it was checked",
        now.gradebook === "red" &&
          /Paused: Toddle changed · last checked (?!never)/.test(
            await opts.textContent("#compat-gradebook"),
          ),
        { now, text: await opts.textContent("#compat-gradebook") },
      );
      await g.close();
    }

    /* ---- Mzizi only: whatever Toddle's design tokens say, the panel
       wears Mzizi's colours, and nothing of Toddle's look is read ---- */
    {
      const a = await open(ctx, "/platform/1/attendance?tokens=broken");
      const alex = '[aria-label="Show profile details for Moyo, Alex"]';
      await a.waitForSelector(alex);
      await a.click(alex);
      await a.waitForSelector(".tee-sb-panel .tee-sb-sub", { timeout: 8000 });
      const look = await a.evaluate(() => ({
        sub: getComputedStyle(
          document.querySelector(".tee-sb-panel .tee-sb-sub"),
        ).color,
        rule: document.getElementById("tee-live-tokens")?.textContent ?? "",
      }));
      check(
        "the panel wears Mzizi's colours whatever Toddle sets: its secondary text is Mzizi's (#5d5d5b), and nothing of Toddle's look is adopted",
        look.sub === "rgb(93, 93, 91)" && look.rule === "",
        look,
      );
      await a.close();
    }

    /* ---- Copy report: the masked new format, no student data ---- */
    const menuUrl = `chrome-extension://${id}/${MENU}`;
    const optionsUrl = `chrome-extension://${id}/${OPTIONS}#compatibility`;
    {
      await opts.evaluate(() => {
        navigator.clipboard.writeText = (t) => {
          window.__copied = t;
          return Promise.resolve();
        };
      });
      await opts.click("#compat-copy");
      await opts.waitForFunction(() => typeof window.__copied === "string");
      const text = await opts.evaluate(() => window.__copied);
      let report = null;
      try {
        report = JSON.parse(text);
      } catch {}
      const c = (cid) => report?.contracts.find((x) => x.id === cid);
      const ak = c("gradebook.header.assignment-key");
      const tk = c("gradebook.header.tool-key");
      console.log(`      report (from the stand-in): ${text}`);
      check(
        "Copy report: JSON with the version, Chrome's version, every feature's level and every contract (and no Toddle look, which the extension no longer reads)",
        report?.kind === "tee-compat-report" &&
          /^\d+\.\d+\.\d+/.test(report.extension) &&
          /^\d+$/.test(report.chrome) &&
          report.features.gradebook === "red" &&
          !("look" in report.features) &&
          report.contracts.length >= 20,
        report && { ...report, contracts: report.contracts.length },
      );
      check(
        "…it says exactly what the new header keys look like, masked: header-cell-<digits> and col:<uuid>",
        ak?.status === "changed" &&
          ak.shape.keys.includes("header-cell-<digits>") &&
          tk?.status === "changed" &&
          tk.shape.keys.includes("col:<uuid>") &&
          ak.path === "/platform/<digits>/gradebook/assessments",
        { ak, tk },
      );
      const leaked = studentData().filter((d) => text.includes(d));
      check(
        "🔍 …and carries no student data from the page: no name, email, student or assessment id, assessment title",
        leaked.length === 0,
        leaked,
      );
    }

    /* ---- nothing is sent unless the teacher opts in ---- */
    {
      const m = await ctx.newPage();
      await m.goto(menuUrl);
      await m.waitForSelector("#compat-line");
      await m.waitForTimeout(1500);
      const line = await m.evaluate(() => ({
        level: document
          .getElementById("compat-line")
          .getAttribute("data-level"),
        text: document.getElementById("compat-line-text").textContent,
      }));
      check(
        "the menu's compatibility line: red, one feature paused",
        line.level === "red" && /paused/.test(line.text),
        line,
      );
      await shot(m, "compat-menu-line");
      await m.close();
      await opts.reload();
      await opts.waitForSelector("#compat-features [data-level]");
      await opts.waitForTimeout(1500);
      check(
        "nothing is sent while automatic reports are off (the default), with the menu and the About page open",
        posts.length === 0 &&
          (await opts.getAttribute("#compat-auto", "aria-checked")) === "false",
        posts.length,
      );
    }

    /* ---- opted in: exactly one report, through the feedback form ---- */
    {
      await opts.click("#compat-auto");
      await opts.waitForTimeout(300);
      await opts.reload();
      await opts.waitForSelector("#compat-features [data-level]");
      const end = Date.now() + 5000;
      while (!posts.length && Date.now() < end) await opts.waitForTimeout(100);
      await opts.waitForTimeout(1000);
      /* another of the extension's pages opening: the same report is not
         sent again */
      const m = await ctx.newPage();
      await m.goto(menuUrl);
      await m.waitForSelector("#compat-line");
      await m.waitForTimeout(1500);
      await m.close();
      const f = posts[0] && fields(posts[0]);
      check(
        "with the opt-in: exactly one report, posted to the feedback form, under its own topic, from Nyuchi's no-reply address (no one's own)",
        posts.length === 1 &&
          posts[0].url === FEEDBACK_URL &&
          posts[0].method === "POST" &&
          f.topic === COMPAT_TOPIC &&
          f.email === "no-reply@nyuchi.com" &&
          JSON.stringify(Object.keys(f)) ===
            JSON.stringify([
              "_subject",
              "topic",
              "message",
              "email",
              "version",
            ]),
        posts.map((x) => ({ url: x.url, fields: Object.keys(fields(x)) })),
      );
      const sent = f ? f.message : "";
      check(
        "🔍 …the report it sent leads with a plain-English line, then the masked report, with no student data",
        /^Toddle compatibility report, extension [\d.]+ on Chrome \d+/.test(
          sent,
        ) &&
          /"kind":"tee-compat-report"/.test(sent) &&
          /header-cell-<digits>/.test(sent) &&
          studentData().every((d) => !sent.includes(d)),
        sent.slice(0, 300),
      );
      await shot(opts, "compat-panel");
    }

    /* ---- Send report works without the opt-in ---- */
    {
      await opts.click("#compat-auto"); // off again
      await opts.waitForTimeout(300);
      await opts.click("#compat-send");
      await opts.waitForFunction(
        () =>
          /sent|did not/i.test(
            document.getElementById("compat-status").textContent,
          ),
        null,
        { timeout: 5000 },
      );
      check(
        "Send report sends one, on the teacher's click, with automatic reports off",
        posts.length === 2 && fields(posts[1]).topic === COMPAT_TOPIC,
        posts.length,
      );
    }

    /* ---- the closed loop, for this section ---- */
    {
      const mine = requests.slice(from);
      const outside = outsideToddle(mine, menuUrl, [optionsUrl]);
      const feedback = mine.filter((r) => r.url === FEEDBACK_URL);
      check(
        "🔍 every request in this section went to Toddle, but the two reports, posted to the feedback form from the About page",
        outside.length === 0 &&
          feedback.length === 2 &&
          feedback.every((r) => r.method === "POST" && r.from === optionsUrl),
        { outside, feedback },
      );
    }

    /* ---- Toddle refusing the extension's queries (as it did from 14
       December 2026, by name): the sidebar says why, and the panel shows
       the sidebar red; Toddle answering again turns it green ---- */
    {
      const alex = '[aria-label="Show profile details for Moyo, Alex"]';
      const student = async () => {
        const a = await open(ctx, "/platform/1/attendance");
        await a.waitForSelector(alex);
        await a.waitForTimeout(400);
        await a.click(alex);
        return a;
      };
      gatewayTrouble.refuseOurs = true;
      gatewayTrouble.refused = 0;
      let said = "";
      try {
        const a = await student();
        said = await a
          .waitForSelector(".tee-sb-details .tee-sb-muted", { timeout: 8000 })
          .then(async () => {
            await a.waitForFunction(
              () =>
                /not found/.test(
                  document.querySelector(".tee-sb-details .tee-sb-muted")
                    ?.textContent || "",
                ),
              null,
              { timeout: 8000 },
            );
            return a.textContent(".tee-sb-details .tee-sb-muted");
          })
          .catch(() => "");
        await shot(a, "compat-sidebar-blocked");
        check(
          "Toddle refusing the extension's queries: the sidebar says what is missing and why",
          said.startsWith(
            "This student's details not found: Toddle refused the extension's request",
          ) && gatewayTrouble.refused > 0,
          { said, refused: gatewayTrouble.refused },
        );
        /* the page stays open while the record is written (a moment
           after the check) */
        const red = await levelUntil(opts, "sidebar", "red");
        check(
          "…and the compatibility panel shows the student sidebar red",
          red.sidebar === "red",
          red,
        );
        await a.close();
      } finally {
        gatewayTrouble.refuseOurs = false;
      }
      const a = await student();
      await a.waitForSelector(".tee-sb-panel .tee-sb-sub", { timeout: 8000 });
      const green = await levelUntil(opts, "sidebar", "green");
      check(
        "Toddle answering again: the sidebar loads, and is green again",
        green.sidebar === "green",
        green,
      );
      await a.close();
    }

    /* ---- the checks that run by themselves: on any Toddle page, with
       no one opening the sidebar or the attendance dashboard, the two
       rows are known within moments; red while Toddle refuses ---- */
    {
      /* as if never run: no last run, no sidebar or attendance check */
      const fresh = async () => {
        const sp = await ctx.newPage();
        await sp.goto(`chrome-extension://${id}/${MENU}`);
        await sp.evaluate(
          () =>
            new Promise((r) =>
              chrome.storage.local.get("teeCompat", (got) => {
                const rec = got.teeCompat || { v: 1, at: 0, checks: {} };
                for (const k of Object.keys(rec.checks))
                  if (/^(sidebar|attendance)\./.test(k)) delete rec.checks[k];
                chrome.storage.local.remove("teeCompatSelf", () =>
                  chrome.storage.local.set({ teeCompat: rec }, r),
                );
              }),
            ),
        );
        await sp.close();
      };
      const journal = "/platform/1/class/7001/journal";
      await fresh();
      const grey = await levels(opts);
      const j = await open(ctx, journal);
      const now = await levelUntil(opts, "sidebar", "green", 20000);
      const both = await levelUntil(opts, "attendance", "green", 4000);
      check(
        "the checks that run by themselves: from any Toddle page, the sidebar and attendance rows are known without opening either",
        grey.sidebar === "grey" &&
          now.sidebar === "green" &&
          both.attendance === "green" &&
          !(await j.$(".tee-sb-panel")),
        { before: grey, after: both },
      );
      await j.close();
      await fresh();
      gatewayTrouble.refuseOurs = true;
      try {
        const k = await open(ctx, journal);
        const red = await levelUntil(opts, "sidebar", "red", 20000);
        const red2 = await levelUntil(opts, "attendance", "red", 4000);
        check(
          "…and with Toddle refusing the extension's queries, both go red by themselves",
          red.sidebar === "red" && red2.attendance === "red",
          red2,
        );
        await k.close();
      } finally {
        gatewayTrouble.refuseOurs = false;
      }
      await fresh();
    }

    /* ---- Toddle back as it was: the gradebook comes back ---- */
    {
      const g = await open(ctx, "/platform/1/gradebook/assessments");
      const back = await g
        .waitForSelector(".gbx-arrow", { timeout: 8000 })
        .then(() => true)
        .catch(() => false);
      const now = await levelUntil(opts, "gradebook", "green");
      check(
        "Toddle's header as it was: the gradebook is back, and green again",
        back && now.gradebook === "green",
        now,
      );
      await g.close();
    }
    await opts.close();
  } finally {
    await ctx.unroute("https://formspree.io/**");
    /* leave the opt-in as a new install has it */
    const sp = await ctx.newPage();
    await sp.goto(`chrome-extension://${id}/${MENU}`);
    await sp.evaluate(
      () =>
        new Promise((r) =>
          chrome.storage.local.remove(["teeCompatAuto", "teeCompatSent"], r),
        ),
    );
    await sp.close();
  }
}
