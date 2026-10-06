/**
 * The sidebar's page half marking one student's flags for a reveal
 * (src/page-world/student-sidebar.js), run for real in jsdom: the private port, the
 * DOM, the props React keeps above elements. While flags are concealed, the
 * sidebar's "Show flags" uncovers only the flags this marks, so every case
 * that is not certain must leave a flag unmarked (concealed). The cases are
 * the security review's (docs/security-review.md, "Flag visibility").
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const SRC = readFileSync(
  new URL("../src/page-world/student-sidebar.js", import.meta.url),
  "utf8",
);
const TOKEN = "a".repeat(32);
const OTHER = "b".repeat(32);
/* on, for the page under test (the extension decides it for one address) */
const ON = {
  t: "on",
  on: true,
  path: "/platform/1/class/7001/students",
  programme: true,
};
const flags = (id, token = TOKEN) => ({ t: "flags", id, token });

const fib = (props, ret = null) => ({ memoizedProps: props, return: ret });
const student = (id, ret = null) =>
  fib({}, fib({ id, userType: "student" }, ret));
const KEY = "__reactFiber$x";

function page(html, fibers = () => {}) {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body>${html}</body></html>`,
    {
      url: "https://web.toddleapp.com/platform/1/class/7001/students",
      runScripts: "outside-only",
    },
  );
  const w = dom.window;
  const d = w.document;
  /* the port is node's: its prototype is what the page half captures */
  w.MessagePort = globalThis.MessagePort;
  w.MessageEvent = globalThis.MessageEvent;
  fibers(d);
  w.eval(SRC);
  const ch = new MessageChannel();
  const ev = new w.Event("tee-sidebar-port");
  Object.defineProperty(ev, "ports", { value: [ch.port2] });
  w.dispatchEvent(ev);
  const said = [];
  ch.port1.onmessage = (e) => said.push(e.data);
  const tell = async (...msgs) => {
    for (const m of msgs) {
      ch.port1.postMessage(m);
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  const marked = () =>
    [...d.querySelectorAll("[data-tee-flags]")].map(
      (e) =>
        `${e.id}=${e.getAttribute("data-tee-flags") === TOKEN ? "T" : "?"}`,
    );
  return {
    w,
    d,
    tell,
    marked,
    said,
    /* the window's timers (the page half's clock) go with it */
    close: () => {
      ch.port1.close();
      w.close();
    },
  };
}

const FLAG = 'class="StudentAlerts__container___x"';
const photo = (id, name) =>
  `<div aria-label="Show profile details for ${name}" id="${id}">AB</div>`;

test("the open student's own row: marked, with the reveal's token", async () => {
  const p = page(
    `<ul><li>${photo("t1", "Moyo, Alex")}<span id=f1 ${FLAG}>F</span></li>
     <li>${photo("t2", "Chen, Bo")}<span id=f2 ${FLAG}>F</span></li></ul>`,
    (d) => {
      d.getElementById("t1")[KEY] = student("8001");
      d.getElementById("t2")[KEY] = student("8002");
    },
  );
  await p.tell(ON, flags("8001"));
  assert.deepEqual(p.marked(), ["f1=T"]);
  /* the reveal ends: nothing marked */
  await p.tell(flags(null, ""));
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("A: a neighbour's row with only a name stays unmarked (no climbing past a row)", async () => {
  const p = page(
    `<ul><li><span>Rivera, Ana</span><span id=f2 ${FLAG}>F</span></li>
     <li>${photo("t1", "Moyo, Alex")}</li></ul>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  await p.tell(ON, flags("8001"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("B: a photo whose person cannot be read, a member of staff, or an avatar with no label: unknown, unmarked", async () => {
  for (const [html, setup] of [
    /* props out of reach */
    [
      `<ul><li>${photo("t2", "Rivera, Ana")}<span id=f2 ${FLAG}>F</span></li><li>${photo("t1", "Moyo, Alex")}</li></ul>`,
      (d) => (d.getElementById("t1")[KEY] = student("8001")),
    ],
    /* the sidebar's student beside a member of staff */
    [
      `<div>${photo("t1", "Moyo, Alex")}${photo("s1", "Page, Ian")}<span id=f1 ${FLAG}>F</span></div>`,
      (d) => {
        d.getElementById("t1")[KEY] = student("8001");
        d.getElementById("s1")[KEY] = fib(
          {},
          fib({ id: "5004", userType: "staff" }),
        );
      },
    ],
    /* an avatar Toddle drew with no label beside the sidebar's student */
    [
      `<div>${photo("t1", "Moyo, Alex")}<div class="Avatar__container___x">RA</div><span id=f1 ${FLAG}>F</span></div>`,
      (d) => (d.getElementById("t1")[KEY] = student("8001")),
    ],
    /* a profile link with no id */
    [
      `<div>${photo("t1", "Moyo, Alex")}<a href="/platform/1/student-profile/">?</a><span id=f1 ${FLAG}>F</span></div>`,
      (d) => (d.getElementById("t1")[KEY] = student("8001")),
    ],
  ]) {
    const p = page(html, setup);
    await p.tell(ON, flags("8001"));
    assert.deepEqual(p.marked(), [], html);
    p.close();
  }
});

test("C: a component above the flag that is about the sidebar's student does not outvote the flag's own row", async () => {
  const p = page(
    `<ul><li>${photo("t2", "Rivera, Ana")}<span id=f2 ${FLAG}>F</span></li></ul>`,
    (d) => {
      const list = fib({ id: "8001", userType: "student", children: [] });
      const row = fib({ student: { id: "8002" } }, list);
      d.getElementById("f2")[KEY] = fib({}, row);
      d.getElementById("t2")[KEY] = fib(
        {},
        fib({ id: "8002", userType: "student" }, row),
      );
    },
  );
  await p.tell(ON, flags("8001"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("C: props more than 15 levels up, or over more than one person, are no one's", async () => {
  /* 20 levels between the flag and the student's props */
  let far = fib({ id: "8001", userType: "student" });
  for (let i = 0; i < 20; i++) far = fib({}, far);
  /* a component with two people under it (a list): unknown */
  const listFiber = {
    memoizedProps: { id: "8001", userType: "student" },
    return: null,
  };
  const a = {
    memoizedProps: { id: "8001", userType: "student" },
    return: listFiber,
  };
  const b = {
    memoizedProps: { id: "8002", userType: "student" },
    return: listFiber,
  };
  a.sibling = b;
  listFiber.child = a;
  for (const f of [far, fib({}, listFiber)]) {
    const p = page(
      `<div><span id=f1 ${FLAG}>F</span><span>Moyo, Alex</span></div>`,
      (d) => {
        d.getElementById("f1")[KEY] = f;
      },
    );
    await p.tell(ON, flags("8001"));
    assert.deepEqual(p.marked(), []);
    p.close();
  }
});

test("two students in one row, or another flag in the same container: unmarked", async () => {
  const two = page(
    `<div>${photo("t1", "Moyo, Alex")}${photo("t2", "Chen, Bo")}<span id=f1 ${FLAG}>F</span></div>`,
    (d) => {
      d.getElementById("t1")[KEY] = student("8001");
      d.getElementById("t2")[KEY] = student("8002");
    },
  );
  await two.tell(ON, flags("8001"));
  assert.deepEqual(two.marked(), []);
  two.close();
  /* the sidebar's student's photo, and two separate flags beside it */
  const shared = page(
    `<div>${photo("t1", "Moyo, Alex")}<span id=f1 ${FLAG}>F</span><span id=f2 ${FLAG}>F</span></div>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  await shared.tell(ON, flags("8001"));
  assert.deepEqual(shared.marked(), []);
  shared.close();
  /* …but the parts of one flag (its icons inside it) are that flag */
  const parts = page(
    `<div>${photo("t1", "Moyo, Alex")}<span id=f1 ${FLAG}><i id=i1 class="StudentAlerts__iconContainer___x">a</i><i id=i2 class="StudentAlerts__iconContainer___x">b</i></span></div>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  await parts.tell(ON, flags("8001"));
  assert.deepEqual(parts.marked().sort(), ["f1=T", "i1=T", "i2=T"]);
  parts.close();
});

test("a row React reuses for another student loses its mark before it is drawn", async () => {
  const p = page(
    `<ul><li id=row>${photo("t1", "Moyo, Alex")}<span id=f1 ${FLAG}>F</span></li></ul>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  await p.tell(ON, flags("8001"));
  assert.deepEqual(p.marked(), ["f1=T"]);
  /* React reuses the row: new props, new label, same flag element */
  const t1 = p.d.getElementById("t1");
  t1[KEY] = student("8002");
  t1.setAttribute("aria-label", "Show profile details for Chen, Bo");
  await Promise.resolve(); // the observer's microtask: before any paint
  assert.deepEqual(p.marked(), [], "unmarked at once");
  /* and the text alone changing is noticed too */
  t1[KEY] = student("8001");
  t1.setAttribute("aria-label", "Show profile details for Moyo, Alex");
  await Promise.resolve();
  assert.deepEqual(p.marked(), ["f1=T"]);
  t1[KEY] = student("8002");
  t1.firstChild.data = "BC";
  await Promise.resolve();
  assert.deepEqual(p.marked(), []);
  /* a reveal's end stops watching: nothing is marked again */
  await p.tell(flags(null, ""));
  t1[KEY] = student("8001");
  t1.setAttribute("aria-label", "Show profile details for Moyo, Alex");
  await Promise.resolve();
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("a new token replaces the last one, and the sidebar off unmarks everything", async () => {
  const p = page(
    `<div>${photo("t1", "Moyo, Alex")}<span id=f1 ${FLAG}>F</span></div>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  await p.tell(ON, flags("8001", OTHER));
  assert.deepEqual(p.marked(), ["f1=?"]);
  await p.tell(flags("8001"));
  assert.deepEqual(p.marked(), ["f1=T"]);
  await p.tell({ t: "on", on: false });
  assert.deepEqual(p.marked(), []);
  /* not a numeric id, not a token: nothing */
  await p.tell(ON, flags("8001]"), flags("8001", "x"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

const POPUP = (id, name, inner = "") =>
  `<div class="BasicAccessPoint__popupContainer___t" id=${id}><div class="BasicAccessPoint__name___t">${name}</div>${inner}<div class="StudentAlertsSection__studentAlertsSection___t" id=${id}-flags>F</div></div>`;

test("D: a popover that was not the one Open in Toddle brought up is never marked, whatever name it shows", async () => {
  const p = page(
    `${photo("t1", "Smith, Sam")}<div id=portal>${POPUP("other", "Smith, Sam")}</div>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  await p.tell(ON, { t: "popover", seq: 1, id: "8001" }, flags("8001"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("the popover Open in Toddle brought up for the student: marked; gone with the reveal", async () => {
  const p = page(
    `${photo("t1", "Moyo, Alex")}<div id=portal></div>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  /* Toddle opens its popover on the hover this half makes, a moment later */
  p.d.getElementById("t1").addEventListener("mouseover", () =>
    setTimeout(() => {
      p.d.getElementById("portal").innerHTML = POPUP("pop", "Moyo, Alex");
    }, 5),
  );
  await p.tell(ON, { t: "popover", seq: 1, id: "8001" }, flags("8001"));
  assert.deepEqual(p.marked(), ["pop-flags=T"]);
  /* another popover replaces it (another student, the same name): never */
  p.d.getElementById("portal").innerHTML = POPUP("pop2", "Moyo, Alex");
  await Promise.resolve();
  assert.deepEqual(p.marked(), []);
  /* the reveal ends: the popover is forgotten, and not marked again */
  p.d.getElementById("portal").innerHTML = "";
  await p.tell(flags(null, ""));
  p.d.getElementById("portal").innerHTML = POPUP("pop3", "Moyo, Alex");
  await p.tell(flags("8001"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

/* The re-review's cases (docs/security-review.md, "Flag visibility"): a
   reveal must never climb from a flag to a list, nor take props alone, nor
   a popover that is not the hovered student's. */

test("E: a name as bare text beside the flag, the sidebar's student in the next row: unmarked", async () => {
  const p = page(
    `<ul><li>Rivera, Ana<span id=f2 ${FLAG}>F</span></li>
     <li>${photo("t1", "Moyo, Alex")}</li></ul>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  await p.tell(ON, flags("8001"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("F: a cell with only a flag, the sidebar's student in the next row: unmarked", async () => {
  const p = page(
    `<ul><li><span id=f2 ${FLAG}>F</span></li>
     <li>${photo("t1", "Moyo, Alex")}</li></ul>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  await p.tell(ON, flags("8001"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("G: props about the sidebar's student above a list are not enough: the flag's own row must show them", async () => {
  const p = page(
    `<div id=page>${photo("t1", "Moyo, Alex")}
       <ul><li><span>Rivera, Ana</span><span id=f2 ${FLAG}>F</span></li></ul></div>`,
    (d) => {
      const pageF = fib({ id: "8001", userType: "student" });
      pageF.child = {
        memoizedProps: { id: "8001", userType: "student" },
        child: null,
        sibling: { memoizedProps: { student: {} }, child: null, sibling: null },
      };
      d.getElementById("t1")[KEY] = fib(
        {},
        fib({ id: "8001", userType: "student" }, pageF),
      );
      d.getElementById("f2")[KEY] = fib({}, fib({ row: 1 }, pageF));
    },
  );
  await p.tell(ON, flags("8001"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("H: another student's popover appearing first after the hover is never taken for the hovered student's", async () => {
  const p = page(
    `${photo("t1", "Moyo, Alex")}<div id=portal></div>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  /* a hover elsewhere brings up another student's popover first */
  p.d.getElementById("t1").addEventListener("mouseover", () =>
    setTimeout(() => {
      p.d.getElementById("portal").innerHTML = POPUP("pop", "Smith, Sam");
    }, 5),
  );
  await p.tell(ON, { t: "popover", seq: 1, id: "8001" }, flags("8001"));
  assert.deepEqual(p.marked(), []);
  p.close();
});

test("the hovered student's popover is known by name in either order (Moyo, Alex / Alex Moyo)", async () => {
  const p = page(
    `${photo("t1", "Moyo, Alex")}<div id=portal></div>`,
    (d) => (d.getElementById("t1")[KEY] = student("8001")),
  );
  p.d.getElementById("t1").addEventListener("mouseover", () =>
    setTimeout(() => {
      p.d.getElementById("portal").innerHTML = POPUP("pop", "Alex Moyo");
    }, 5),
  );
  await p.tell(ON, { t: "popover", seq: 1, id: "8001" }, flags("8001"));
  assert.deepEqual(p.marked(), ["pop-flags=T"]);
  p.close();
});

test('names are matched in order: "Lee, Kim" is never "Kim, Lee", nor a name that differs only in punctuation', async () => {
  for (const [hovered, shown] of [
    ["Lee, Kim", "Kim, Lee"],
    ["O.Neil, Ann", "Ann O Neil"],
  ]) {
    const p = page(
      `${photo("t1", hovered)}<div id=portal></div>`,
      (d) => (d.getElementById("t1")[KEY] = student("8001")),
    );
    p.d.getElementById("t1").addEventListener("mouseover", () =>
      setTimeout(() => {
        p.d.getElementById("portal").innerHTML = POPUP("pop", shown);
      }, 5),
    );
    await p.tell(ON, { t: "popover", seq: 1, id: "8001" }, flags("8001"));
    assert.deepEqual(p.marked(), [], `${hovered} / ${shown}`);
    p.close();
  }
});
