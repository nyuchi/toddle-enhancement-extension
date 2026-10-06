/**
 * Tests for src/student-sidebar.js, the sidebar's page half: who a click is
 * about, what only Toddle's page holds, and Toddle's icons as plain shapes.
 * The sidebar itself (the extension's half, in its isolated world) is
 * tested beside its code, in app/features/student-sidebar/. Its data comes
 * from the shared roster, tested in test/roster.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/student-sidebar.js", import.meta.url),
  "utf8",
);
let api;
runInNewContext(source, {
  window: { __TEE_TEST_HOOK__: (a) => (api = a) },
});

test("the admin portal (School setup) is never the sidebar's: Toddle's click stands there", () => {
  for (const p of [
    "/platform/school/1001/students",
    "/platform/school/1001",
    "/platform/school",
  ])
    assert.equal(api.adminPortal(p), true, p);
  for (const p of [
    "/platform/1/class-settings/7001/students",
    "/platform/schoolyard/1",
    "/platform/1/school/students",
    "",
    null,
  ])
    assert.equal(api.adminPortal(p), false, String(p));
  /* checked on every event, not only when the extension says "on" */
  assert.match(
    source,
    /function sidebarOn\(\) \{\s*return ON && !adminPortal\(window\.location\.pathname\);/,
  );
});

test("the full-profile link stays in the programme you are in", () => {
  assert.equal(
    api.profileUrl("/platform/797/learning-course/1/class/2/attendance", "302"),
    "/platform/797/student-profile/302/overview?studentId=302",
  );
  assert.equal(api.profileUrl("/somewhere/else", "302"), null);
  assert.equal(api.profileUrl("/platform/797/courses", null), null);
});

test("the student id is read from the props React keeps above the avatar", () => {
  const fiber = {
    memoizedProps: { "aria-label": "Show profile details for Moyo, Alex" },
    return: {
      memoizedProps: { children: [] },
      return: {
        memoizedProps: {
          id: "8001",
          userType: "student",
          currentUserId: "5001",
        },
        return: null,
      },
    },
  };
  assert.equal(api.studentIdFromFiber(fiber), "8001");
});

test("only a student's numeric id is taken, never a staff member's or anything else", () => {
  const staff = {
    memoizedProps: { id: "5001", userType: "staff" },
    return: null,
  };
  assert.equal(api.studentIdFromFiber(staff), null);
  const odd = {
    memoizedProps: { id: "1/../2", userType: "student" },
    return: {
      memoizedProps: { id: "8002", userType: "student" },
      return: null,
    },
  };
  assert.equal(api.studentIdFromFiber(odd), "8002");
  assert.equal(api.studentIdFromFiber(null), null);
  assert.equal(api.studentIdFromFiber({ return: null }), null);
});

/* While flags are concealed, the sidebar's "Show flags" shows one student's
   flags in Toddle's page too: this half ties a flag to its student, and
   anything it cannot tie to exactly one student stays concealed. */
test("a flag's student from its props: one student, no one, or unknown (fail closed)", () => {
  const up = (...props) =>
    props.reduceRight((r, p) => ({ memoizedProps: p, return: r }), null);
  /* "8001": that student; "": no person within reach; "?": unknown */
  const own = (f) => {
    const o = api.ownerFromFiber(f);
    return o.kind === "student" ? o.id : o.kind === "none" ? "" : "?";
  };
  /* inside Toddle's access point (the popover is drawn inside it) */
  assert.equal(
    own(up({}, { className: "x" }, { id: "8001", userType: "STUDENT" })),
    "8001",
  );
  /* the nearest wins: a row's student before the page's */
  assert.equal(
    own(
      up(
        {},
        { id: "8002", userType: "student" },
        { id: "8001", userType: "student" },
      ),
    ),
    "8002",
  );
  /* a member of staff, or a malformed id, nearest: unknown, never a
     student further up */
  assert.equal(
    own(
      up(
        { id: "5001", userType: "staff" },
        { id: "8001", userType: "student" },
      ),
    ),
    "?",
  );
  assert.equal(
    own(
      up(
        { id: "8001]", userType: "student" },
        { id: "8002", userType: "student" },
      ),
    ),
    "?",
  );
  /* 15 levels at most, as for an avatar */
  const deep = (n) =>
    up(...Array.from({ length: n }, () => ({})), {
      id: "8001",
      userType: "student",
    });
  assert.equal(own(deep(14)), "8001");
  assert.equal(own(deep(15)), "");
  /* a component with more than one person under it: unknown */
  const list = { memoizedProps: { id: "8001", userType: "student" } };
  const a = {
    memoizedProps: { id: "8001", userType: "student" },
    return: list,
  };
  const b = { memoizedProps: { id: "8002", userType: "staff" }, return: list };
  a.sibling = b;
  list.child = a;
  assert.equal(own({ memoizedProps: {}, return: list }), "?");
  /* one person under it (its own avatar): still that student */
  a.sibling = null;
  assert.equal(own({ memoizedProps: {}, return: list }), "8001");
  /* other shapes are no one's */
  assert.equal(own(up({}, { studentId: "8001" })), "");
  assert.equal(own(null), "");
  /* the same flags as the extension conceals */
  const concealing = readFileSync(
    new URL("../app/features/flags/concealing.ts", import.meta.url),
    "utf8",
  );
  const list2 = concealing
    .slice(concealing.indexOf("export const FLAG_SELECTORS"))
    .split("];")[0];
  assert.deepEqual(
    [...api.FLAG_SELECTORS],
    [...list2.matchAll(/'(\[class\*=[^']+)'/g)].map((m) => m[1]),
  );
});

test("the panel's heading is the name in the avatar's label", () => {
  assert.equal(
    api.nameFromLabel("Show profile details for Moyo, Alex"),
    "Moyo, Alex",
  );
  assert.equal(api.nameFromLabel(null), "");
});

test("an id is encoded, never spliced raw into the link", () => {
  assert.equal(
    api.profileUrl("/platform/797/x", "1/../2?a"),
    "/platform/797/student-profile/1%2F..%2F2%3Fa/overview?studentId=1%2F..%2F2%3Fa",
  );
});

const plain = (x) => JSON.parse(JSON.stringify(x));
const chain = (...props) =>
  props.reduceRight((up, p) => ({ memoizedProps: p, return: up }), null);

test("who an avatar is: a student or a member of staff, by a numeric id", () => {
  assert.deepEqual(
    plain(api.personFromFiber(chain({}, { id: "5003", userType: "staff" }))),
    { id: "5003", type: "staff" },
  );
  assert.equal(
    api.studentIdFromFiber(chain({}, { id: "5003", userType: "staff" })),
    null,
  );
  assert.equal(
    api.personFromFiber(chain({ id: "x1", userType: "parent" })),
    null,
  );
});

test("the class a teacher's row is about, from the props above it", () => {
  assert.deepEqual(
    plain(
      api.classFromFiber(
        chain(
          {},
          { id: "5003", userType: "staff" },
          { course: { id: "7001", title: "Biology 1" } },
        ),
      ),
    ),
    { id: "7001", title: "Biology 1" },
  );
  assert.deepEqual(plain(api.classFromFiber(chain({ courseId: 7002 }))), {
    id: "7002",
    title: "",
  });
  assert.equal(api.classFromFiber(chain({ course: { id: "a/b" } })), null);
  assert.equal(api.classFromFiber(chain({})), null);
});

test("starting Toddle's chat: a family channel is the student's id, flagged", () => {
  assert.deepEqual(plain(api.chatActions("8001", true)[0]), {
    type: "SET_MESSAGING_USER_ID login",
    payload: { id: "8001", isFamilyChannel: true },
  });
});

test("starting Toddle's chat: exactly Toddle's two actions, a person's chat", () => {
  assert.deepEqual(plain(api.chatActions(5004)), [
    {
      type: "SET_MESSAGING_USER_ID login",
      payload: { id: "5004", isFamilyChannel: false },
    },
    { type: "SET_GLOBAL_TRAY_RETRACTED_STATE login", payload: false },
  ]);
});

test("Toddle's store: the Provider's, found breadth-first under the root", () => {
  const store = { getState: () => ({}), dispatch: () => {} };
  const root = {
    memoizedProps: null,
    child: {
      memoizedProps: { store: { getState: 1 } }, // not a store
      sibling: { memoizedProps: {}, child: null, sibling: null },
      child: { memoizedProps: { store }, child: null, sibling: null },
    },
  };
  assert.equal(api.storeFromFiber(root), store);
  assert.equal(api.storeFromFiber(root, 2), null); // the walk is bounded
  assert.equal(api.storeFromFiber(null), null);
});

test("only a store with Toddle's messaging in it is used", () => {
  assert.equal(api.chatReady({ login: { messagingChatId: null } }), true);
  assert.equal(api.chatReady({ login: { isGlobalTrayEnabled: true } }), true);
  assert.equal(api.chatReady({ login: {} }), false);
  assert.equal(api.chatReady({}), false);
  assert.equal(api.chatReady(null), false);
});

test("the academic year, from Toddle's own request bodies", () => {
  assert.equal(
    api.yearInBody('{"variables":{"id":"1","academicYearIds":["9001"]}}'),
    "9001",
  );
  assert.equal(api.yearInBody('{"academicYearId":"42","x":1}'), "42");
  assert.equal(api.yearInBody('{"academicYearIds":"7"}'), "7");
  assert.equal(api.yearInBody('{"academicYearIds":["x"]}'), null);
  assert.equal(api.yearInBody(null), null);
});

const LABEL_CACHE = {
  "ConfigurationResponse:1::StudentProfileFirstAdditionalFieldLabel": {
    value: '"studentProfileFields:person_id"',
  },
  "ConfigurationResponse:1::StudentProfileSecondAdditionalFieldLabel": {
    value: "studentProfileFields:mobile_phone",
  },
  "ConfigurationResponse:1::StudentProfileThirdAdditionalFieldLabel": {
    value: '"studentProfileFields:student_group"',
  },
  "ConfigurationResponse:1::StudentProfileFourthAdditionalFieldLabel": {
    value: "studentProfileFields:room_number",
  },
  "ConfigurationResponse:1::StudentProfileEighthAdditionalFieldLabel": {
    value: '""',
  },
  "Student:8001": { value: "not a label" },
};

test("the additional fields' labels, from the school's settings in Toddle's cache", () => {
  assert.deepEqual(plain(api.fieldLabels(LABEL_CACHE)), [
    "studentProfileFields:person_id",
    "studentProfileFields:mobile_phone",
    "studentProfileFields:student_group",
    "studentProfileFields:room_number",
    "",
    "",
    "",
    "",
  ]);
  assert.deepEqual(plain(api.fieldLabels(null)), [
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ]);
});

test("Toddle's Apollo client, found under the root like the store", () => {
  const client = { cache: { extract: () => ({}) } };
  const root = {
    memoizedProps: null,
    child: {
      memoizedProps: { client: {} },
      child: { memoizedProps: { client }, child: null, sibling: null },
      sibling: null,
    },
  };
  assert.equal(api.clientFromFiber(root), client);
  assert.equal(api.clientFromFiber(null), null);
});

test("a school setting from Toddle's cache: JSON quotes off; absent is null", () => {
  const cache = {
    "ConfigurationResponse:1::FeatureFlag:Toddle2.0Timetable": {
      value: '"true"',
    },
    "ConfigurationResponse:1::Setting:Other": { value: "x" },
  };
  assert.equal(api.settingIn(cache, "Toddle2.0Timetable"), "true");
  assert.equal(api.settingIn(cache, "Missing"), null);
  assert.equal(api.settingIn(null, "Toddle2.0Timetable"), null);
});

test("a profile link names its student; nothing else does", () => {
  assert.equal(
    api.studentFromHref(
      "/platform/1/student-profile/8001/overview?studentId=8001",
    ),
    "8001",
  );
  assert.equal(
    api.studentFromHref(
      "https://web.toddleapp.com/platform/9/student-profile/42",
    ),
    "42",
  );
  assert.equal(
    api.studentFromHref("/platform/1/student-profile/abc/overview"),
    null,
  );
  assert.equal(
    api.studentFromHref("/platform/1/staff-profile/5/overview"),
    null,
  );
  assert.equal(api.studentFromHref(null), null);
});

/* ------------- reaching the real profile outside /platform/<n> ------------ */

/* The admin portal is not under /platform/<n>, so profileUrl() cannot build an
   address there and the "Open full profile" button was never rendered: the
   sidebar took over the click and then offered no way onward. These cover the
   fallback to the address the click already carried. */

test("profileHrefFor prefers the address it can build", () => {
  assert.equal(
    api.profileHrefFor(
      "/platform/797/courses",
      "302",
      "/admin/student-profile/302",
    ),
    "/platform/797/student-profile/302/overview?studentId=302",
  );
});

test("profileHrefFor falls back to the link that was clicked", () => {
  assert.equal(
    api.profileHrefFor("/admin/students", "302", "/admin/student-profile/302"),
    "/admin/student-profile/302",
  );
});

test("profileHrefFor gives up rather than inventing an address", () => {
  assert.equal(api.profileHrefFor("/admin/students", "302", ""), null);
  assert.equal(api.profileHrefFor("/admin/students", "302", null), null);
  assert.equal(
    api.profileHrefFor("/admin/students", "302", "/admin/not-a-profile"),
    null,
    "a link that is not a profile link is not a way to a profile",
  );
});

test("a fallback address is refused unless it is a path on this site", () => {
  /* Whatever comes back goes straight into an href, and studentFromHref
     matches the path anywhere in the string — so an absolute URL carrying a
     plausible path would otherwise become a link off Toddle. */
  for (const bad of [
    "javascript:alert(1)",
    "https://evil.example/student-profile/302",
    "//evil.example/student-profile/302",
    "http://web.toddleapp.com/student-profile/302",
    "/admin/student-profileX/302",
    "admin/student-profile/302",
  ])
    assert.equal(api.profileHrefFor("/admin/students", "302", bad), null, bad);

  /* Same-origin paths still work, wherever in Toddle they live. */
  for (const good of [
    "/student-profile/302",
    "/admin/student-profile/302",
    "/admin/school/4/student-profile/302/overview?tab=x",
  ])
    assert.equal(
      api.profileHrefFor("/admin/students", "302", good),
      good,
      good,
    );
});

/* ---------- Toddle's own icons, drawn live and safely ---------- */

/* Element trees as React makes them: { type, props }. */
const h = (type, props, ...children) => ({
  type,
  props: { ...props, ...(children.length ? { children } : {}) },
});
/* As Toddle writes its icons: forwardRef((props, ref) => <svg>…</svg>) */
const CloseOutlined = {
  $$typeof: Symbol.for("react.forward_ref"),
  render: (props) =>
    h(
      "svg",
      { viewBox: "0 0 100 100", ...props },
      h("path", { d: "M10 10L90 90", fillRule: "evenodd" }),
    ),
};

test("a Toddle icon becomes a shape of SVG drawing elements, nothing else", () => {
  assert.deepEqual(plain(api.iconShape(h(CloseOutlined, {}))), {
    tag: "svg",
    attrs: { viewBox: "0 0 100 100" },
    children: [
      {
        tag: "path",
        attrs: { d: "M10 10L90 90", "fill-rule": "evenodd" },
        children: [],
      },
    ],
  });
});

test("an icon's shape keeps no handlers, no references, no foreign elements, and colours become currentColor", () => {
  const nasty = () =>
    h(
      "svg",
      {
        viewBox: "0 0 24 24",
        onClick: () => 1,
        style: { x: 1 },
        dangerouslySetInnerHTML: { __html: "<img>" },
      },
      h("path", {
        d: "M0 0",
        fill: "#ff0000",
        stroke: "url(#g)",
        href: "javascript:alert(1)",
      }),
      h("foreignObject", {}, h("div", {}, "hi")),
      h("script", {}, "alert(1)"),
      h("image", { href: "https://evil.example/x.png" }),
      "text node",
      h("path", { d: 'M0 0" onload="x' }),
    );
  const shape = plain(api.iconShape(h(nasty, {})));
  assert.deepEqual(shape, {
    tag: "svg",
    attrs: { viewBox: "0 0 24 24" },
    children: [
      { tag: "path", attrs: { d: "M0 0", fill: "currentColor" }, children: [] },
      { tag: "path", attrs: {}, children: [] },
    ],
  });
});

test("Toddle's icons as exported: a class wrapper around memo(forwardRef(...)), drawn through", () => {
  /* WithSystemIcon: render() reads only this.props, adds a class name */
  function WithSystemIcon() {}
  WithSystemIcon.prototype.isReactComponent = {};
  WithSystemIcon.prototype.render = function () {
    return h(
      { $$typeof: Symbol.for("react.memo"), type: CloseOutlined },
      { className: "fill-current", "aria-hidden": true, ...this.props },
    );
  };
  assert.deepEqual(plain(api.iconShape(h(WithSystemIcon, {}))), {
    tag: "svg",
    attrs: { viewBox: "0 0 100 100" },
    children: [
      {
        tag: "path",
        attrs: { d: "M10 10L90 90", "fill-rule": "evenodd" },
        children: [],
      },
    ],
  });
});

test("an icon that needs more than its props (a hook, a class without render) is not drawn", () => {
  const usesHook = () => {
    throw new Error("Invalid hook call");
  };
  assert.equal(api.iconShape(h(usesHook, {})), null);
  function Klass() {}
  Klass.prototype.isReactComponent = {};
  assert.equal(api.iconShape(h(Klass, {})), null);
  function Throws() {}
  Throws.prototype.isReactComponent = {};
  Throws.prototype.render = function () {
    return this.context.theme; // needs more than props
  };
  assert.equal(api.iconShape(h(Throws, {})), null);
});

test("Toddle's icon module is found by reading module code, and only it is run", () => {
  const ran = [];
  const icons = {
    CloseOutlined,
    CopyOutlined: CloseOutlined,
    MultipleUsersOutlined: CloseOutlined,
  };
  const req = (id) => {
    ran.push(id);
    return id === "icons" ? icons : {};
  };
  req.m = {
    other: function () {
      /* some module with side effects */
    },
    icons: function () {
      return { CloseOutlined: 1, CopyOutlined: 1, MultipleUsersOutlined: 1 }; // CloseOutlined: CopyOutlined: MultipleUsersOutlined:
    },
  };
  assert.equal(api.findIconExports(req), icons);
  assert.deepEqual(ran, ["icons"], "no other module is run");
  assert.equal(api.findIconExports(null), null);
  assert.equal(
    api.findIconExports(Object.assign(() => ({}), { m: { a: () => 1 } })),
    null,
  );
});

test("every role's icon, by the first name Toddle exports for it", () => {
  const out = plain(
    api.iconShapes({
      CloseOutlined,
      UserProfileOutlined: CloseOutlined,
      ChatOutlined: CloseOutlined,
      EyeOutlined: () => {
        throw new Error("needs a hook");
      },
    }),
  );
  assert.deepEqual(Object.keys(out).sort(), ["close", "message", "profile"]);
  assert.equal(out.close.name, "CloseOutlined");
  assert.equal(out.profile.name, "UserProfileOutlined");
  assert.equal(out.message.shape.tag, "svg");
});

test("a dashboard 'Now:' line's class and block, from its attributes", () => {
  const attrs = {
    "data-tee-class": "7004",
    "data-tee-title": "Chemistry 1",
    "data-tee-block": "Block 3",
    "data-tee-time": "11:30 - 12:50 pm",
    "data-tee-start": "690",
    "data-tee-end": "770",
  };
  assert.deepEqual(plain(api.lineClass((a) => attrs[a] ?? null)), {
    classId: "7004",
    title: "Chemistry 1",
    block: {
      label: "Block 3",
      time: "11:30 - 12:50 pm",
      start: 690,
      end: 770,
      today: true,
    },
  });
  assert.equal(
    api.lineClass((a) => (a === "data-tee-start" ? "soon" : null)).block.start,
    null,
  );
});

/* The page half draws nothing: the sidebar is the extension's, in its own
   world, in a closed shadow root. No element of its own, no markup, no
   style here; it talks on its private port, never on the window. The one
   thing it writes is one attribute, the reveal's token, on Toddle's own
   flag elements of the student the sidebar shows while flags are
   concealed (app/features/flags/reveal.ts): its value is the extension's
   token, checked, never anything from the page. */
test("the page half draws nothing and posts nothing on the window", () => {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const writes = [
    ...code.matchAll(/\.(setAttribute|removeAttribute)\(([^)]*)\)/g),
  ];
  assert.deepEqual(
    writes.map((m) => m[0]),
    [
      ".removeAttribute(FLAG_ATTR)",
      ".setAttribute(FLAG_ATTR, token)",
      ".removeAttribute(FLAG_ATTR)",
    ],
  );
  assert.match(code, /var FLAG_ATTR = "data-tee-flags";/);
  assert.doesNotMatch(
    code.replace(/\.setAttribute\(FLAG_ATTR, token\)/, ""),
    /createElement|innerHTML|insertAdjacent|appendChild|insertBefore|\.style\b|setAttribute|classList|textContent\s*=/,
  );
  assert.doesNotMatch(code, /\.postMessage\(/);
  assert.match(
    code,
    /var portPost = uncurry\(MessagePort\.prototype\.postMessage\);/,
  );
  /* the port is taken once, at document_start, from the bridge's event */
  assert.match(
    code,
    /window\.addEventListener\("tee-sidebar-port", takePort, true\);/,
  );
  assert.match(code, /if \(PORT \|\| !p\) return;/);
});
