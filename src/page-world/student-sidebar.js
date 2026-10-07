/* Toddle Enhancement Extension — the student sidebar, its page half (MAIN world, document_start).
 *
 * The sidebar itself (the panel, its data, every button) is the extension's
 * own, in its isolated world, in a closed shadow root that no script on
 * Toddle's page can reach (src/features/student-sidebar). This half does
 * only what needs Toddle's page itself, and draws nothing:
 *
 *  - who a click is about: the props React keeps above an avatar (an `id`
 *    with `userType` "student" or "staff"), a profile link, a student list's
 *    props, the gradebook's canvas (src/page-world/gradebook-grid.js says which
 *    student, through a private handle);
 *  - keeping Toddle's own popover shut while the sidebar is on: the real
 *    hover and click never reach Toddle's trigger. A Cmd, Ctrl, Shift or
 *    middle click is Toddle's, unchanged;
 *  - what only the page holds: the academic year Toddle is showing (from its
 *    own requests), the school's settings in Toddle's Apollo cache (which
 *    timetable, the additional fields' labels), whether Toddle's chat can
 *    open, Toddle's icons, and what the Attendance dashboard already loaded;
 *  - opening Toddle's own chat with one person, and Toddle's own student
 *    popover (its flags), when the extension asks;
 *  - the page's clock, so the sidebar's "Now" agrees with the dashboard's.
 *
 * It reads; it does not decide or format. Whether the sidebar is on, and on
 * which address (never the admin portal), whether a profile address can be
 * built there, which school settings and which of Toddle's icons to read,
 * what a setting's value means, the academic year kept between pages, and
 * a dashboard line's class and block are all worked out in the extension's
 * world (src/features/student-sidebar/page.ts, src/toddle/school.ts) from
 * the raw values sent from here.
 *
 * It talks to the extension's half on a private channel: a MessagePort that
 * src/content/channels.ts hands it at document_start, synchronously, before
 * Toddle's own scripts run. Nothing goes on the window, so a script that
 * arrives later cannot post on the port, read from it, or ask this half for
 * anything. A script that was in this window first (a same-origin opener
 * can be) could, which is why the sidebar checks everything it hears again
 * (SECURITY.md, "The honest limit").
 */
(function () {
  "use strict";
  /* src/page-world/gradebook-grid.js's handle for the student column's clicks, taken
     and removed from window first, before anything here could stop early:
     a handle left behind would let a page script listen to those clicks.
     It is given this file's answers further down. */
  var CLICKS = null;
  try {
    CLICKS = window.__TEE_STUDENT_CLICKS__ || null;
    delete window.__TEE_STUDENT_CLICKS__;
  } catch {}

  if (window.__TEE_STUDENT_SIDEBAR__ === true) return;
  window.__TEE_STUDENT_SIDEBAR__ = true;

  /* Own properties only: an assignment walks the prototype chain, where a
     page script can have put a setter on Object.prototype. */
  var defineOwn = Object.defineProperty;

  var TRIGGER = '[aria-label^="Show profile details for"]';
  var POPUP = '[class*="BasicAccessPoint__popupContainer"]';
  /* The Attendance dashboard's Students tab: avatar and name side by side. */
  var DASH =
    '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
  /* The "Now: <class> · <teacher>" line under a name: the host
     src/features/attendance-now draws it in, with its class and block. */
  var NOW_LINE = ".tee-dash-now[data-tee-class]";
  /* The extension's own shadow hosts (src/runtime/mount.tsx): never ours to
     take a click from, except the Attendance dashboard's lines under a
     name (src/features/attendance-now), which open that student as the
     name beside them does, and the "Now:" line that student's class. */
  var OURS = "[data-tee-feature]";
  /* Toddle's student-flag components, as src/features/flags/concealing.ts
     lists them (a test holds the two equal), and the attribute that marks
     the flags of the one student the sidebar shows while flags are
     concealed (src/features/flags/reveal.ts). */
  var FLAG_SELECTORS = [
    '[class*="StudentAlerts__container"]',
    '[class*="StudentAlerts__iconContainer"]',
    '[class*="StudentAlertIcons__alertIconsWrapper"]',
    '[class*="StudentAlertsSection__studentAlertsSection"]',
  ];
  var FLAG_ATTR = "data-tee-flags";
  /* the Students tab's lines (src/features/attendance-now) and the
     Excusals tab's name line (src/features/attendance-excusals): in the
     avatar-and-name box, they open that student as the name does */
  var DASH_LINES =
    '[data-tee-feature="attendance-now"], [data-tee-feature="attendance-excusals"]';
  /* A table's cell and row, as an HTML table or as ARIA roles. */
  var CELL = 'td, th, [role="cell"], [role="gridcell"]';
  var ROW = 'tr, [role="row"]';

  /* ================= pure helpers (tested in test/student-sidebar.test.mjs) ================= */

  /** The name in an avatar's label ("Show profile details for Moyo, Alex"
      → "Moyo, Alex"). */
  function labelName(label) {
    return String(label || "")
      .replace(/^Show profile details for\s*/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /** "Moyo, Alex" → "Alex Moyo": the other way Toddle writes a name. */
  function flipName(name) {
    var at = name.indexOf(", ");
    return at > 0 ? name.slice(at + 2) + " " + name.slice(0, at) : name;
  }

  /** Is this the Attendance dashboard (any tab)? */
  function onDashboard(pathname) {
    return /\/attendance-dashboard(?:[/?#]|$)/i.test(String(pathname || ""));
  }

  /**
   * The avatar-and-name box of a dashboard row, around `trigger` (Toddle's
   * "Show profile details for …" avatar), or null when it is not in one:
   * the Students tab's own container (DASH); on any other tab of the
   * dashboard, the nearest element in the avatar's table cell (up to four
   * levels above it) that holds the avatar and, after it, an element with
   * the student's name, as the label gives it or first name first. Read
   * here, in the page, because a click on a row is taken or left as it
   * happens. src/toddle/attendance/dashboard.ts finds rows the same way
   * (dashboard.test.ts runs both on the same pages), so the sidebar takes
   * the clicks on the rows the dashboard's lines are drawn for.
   */
  function rowBox(trigger, dashboard) {
    var dash = trigger.closest(DASH);
    if (dash) return dash;
    if (!dashboard) return null;
    var cell = trigger.closest(CELL);
    if (!cell || !cell.closest(ROW)) return null;
    var name = labelName(trigger.getAttribute("aria-label"));
    if (!name) return null;
    var names = [name, flipName(name)];
    var el = trigger.parentElement;
    for (var depth = 0; el && depth < 4; depth++, el = el.parentElement) {
      var kids = el.children;
      var after = false;
      for (var i = 0; i < kids.length; i++) {
        if (!after) {
          after = kids[i].contains(trigger);
          continue;
        }
        var text = (kids[i].textContent || "").replace(/\s+/g, " ");
        if (text.indexOf(names[0]) !== -1 || text.indexOf(names[1]) !== -1)
          return el;
      }
      if (el === cell) return null;
    }
    return null;
  }

  /** Is a link's address a path on this site to a student's profile (the
      way out a click on it would have taken)? Reading the link: the panel
      offers that address in its place (the extension checks it again,
      src/features/student-sidebar/logic.ts profileHrefFor). */
  function profileLink(href) {
    href = String(href || "");
    if (href.charAt(0) !== "/" || href.charAt(1) === "/") return false;
    if (
      !/^\/[\w\-./]*\/student-profile\//.test(href) &&
      href.indexOf("/student-profile/") !== 0
    )
      return false;
    return !!studentFromHref(href);
  }

  function propsOf(f) {
    var p = f && (f.memoizedProps || f.pendingProps);
    return p && typeof p === "object" ? p : null;
  }

  /** Who an avatar is, from the props React keeps above it: the nearest
      component with `userType` "student" or "staff" and a numeric `id`. */
  function personFromFiber(fiber) {
    for (var f = fiber, depth = 0; f && depth < 15; f = f.return, depth++) {
      var p = propsOf(f);
      var type = p && String(p.userType).toLowerCase();
      if (
        (type === "student" || type === "staff") &&
        /^\d+$/.test(String(p.id))
      )
        return { id: String(p.id), type: type };
    }
    return null;
  }

  function studentIdFromFiber(fiber) {
    var who = personFromFiber(fiber);
    return who && who.type === "student" ? who.id : null;
  }

  /* What can be told about whose a flag is: one student; no one at all
     (nothing that is a person within reach); or not for certain. Anything
     but one student keeps a flag concealed. */
  var NOBODY = { kind: "none" };
  var UNSURE = { kind: "unknown" };
  function isPerson(p) {
    var type = p && String(p.userType).toLowerCase();
    return type === "student" || type === "staff";
  }

  /** How many components below this one are people (any `userType`
      "student" or "staff"), up to `most` + 1; Infinity when there are too
      many components to look through (then nobody can say). */
  function peopleBelow(fiber, most) {
    var seen = 0,
      count = 0;
    var stack = fiber && fiber.child ? [fiber.child] : [];
    while (stack.length) {
      var f = stack.pop();
      if (++seen > 3000) return Infinity;
      if (isPerson(propsOf(f)) && ++count > most) return count;
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return count;
  }

  /** The student a flag of Toddle's belongs to, from the props React keeps
      above it: the nearest component (15 levels up at most, as for an
      avatar) that is a person (`userType` and a numeric `id`, as Toddle's
      access point carries them). One student: { kind: "student", id }. A
      member of staff, a malformed id, or a component with more than one
      person under it (a list, a page about several people): unknown. No
      person within reach: none. Only a component the flag is drawn inside
      counts (its ancestors). */
  function ownerFromFiber(fiber) {
    for (var f = fiber, depth = 0; f && depth < 15; f = f.return, depth++) {
      var p = propsOf(f);
      if (!isPerson(p)) continue;
      if (String(p.userType).toLowerCase() !== "student") return UNSURE;
      if (!/^\d{1,30}$/.test(String(p.id))) return UNSURE;
      if (peopleBelow(f, 1) > 1) return UNSURE;
      return { kind: "student", id: String(p.id) };
    }
    return NOBODY;
  }

  /** The class a row is about, from the props of a component above the
      avatar: a `course` or `class` object with a numeric id (Toddle calls
      classes courses), or a `courseId` / `classId`. null when none. */
  function classFromFiber(fiber) {
    for (var f = fiber, depth = 0; f && depth < 40; f = f.return, depth++) {
      var p = propsOf(f);
      if (!p) continue;
      var c = p.course || p.class || p.courseDetails;
      if (c && typeof c === "object" && /^\d+$/.test(String(c.id)))
        return { id: String(c.id), title: c.title || c.name || "" };
      var id = p.courseId != null ? p.courseId : p.classId;
      if (id != null && /^\d+$/.test(String(id)))
        return { id: String(id), title: "" };
    }
    return null;
  }

  /** The student a profile link goes to: "/platform/1/student-profile/8001/…"
      -> "8001". null for anything else. */
  function studentFromHref(href) {
    var m = String(href || "").match(
      /\/student-profile\/(\d{1,30})(?:[/?#]|$)/,
    );
    return m ? m[1] : null;
  }

  /** A name as one key, in "First Last" order: "Moyo, Alex" and "Alex
      Moyo" are the same name, and "Lee, Kim" and "Kim, Lee" are not.
      Words are split on spaces only, so punctuation stays part of a name
      and any difference there means no match. "" for none. */
  function nameKey(name) {
    var n = String(name || "")
      .toLowerCase()
      .trim();
    var comma = n.indexOf(",");
    if (comma !== -1)
      n = n.slice(comma + 1).trim() + " " + n.slice(0, comma).trim();
    return n.split(/\s+/).filter(Boolean).join(" ");
  }

  /** "Show profile details for Moyo, Alex" -> "Moyo, Alex". */
  function nameFromLabel(label) {
    return String(label || "")
      .replace(/^Show profile details for\s*/, "")
      .trim();
  }

  /* Toddle's own chat with one person, started the way Toddle's popover
     starts it: its message menu tells Toddle's store whose chat to open and
     to bring the messaging tray out, and Toddle's messaging widget opens (or
     creates) that personal chat itself. These two actions, nothing else,
     and only when the extension asks after a person's click. A person's
     chat (a teacher, the student, one family member) by their id; a
     student's family channel by the student's id, with isFamilyChannel. */
  function chatActions(userId, familyChannel) {
    return [
      {
        type: "SET_MESSAGING_USER_ID login",
        payload: { id: String(userId), isFamilyChannel: !!familyChannel },
      },
      { type: "SET_GLOBAL_TRAY_RETRACTED_STATE login", payload: false },
    ];
  }

  /** Breadth-first through React's tree: the first thing `pick` finds in a
      component's props. Bounded. */
  function findInTree(rootFiber, limit, pick) {
    var queue = rootFiber ? [rootFiber] : [];
    for (var seen = 0; queue.length && seen < (limit || 3000); seen++) {
      var f = queue.shift();
      var p = propsOf(f);
      var hit = p && pick(p);
      if (hit) return hit;
      if (f.child) queue.push(f.child);
      if (f.sibling) queue.push(f.sibling);
    }
    return null;
  }

  /** Toddle's store, from the React tree under its root: the first
      component (react-redux's Provider) with a `store` that can getState
      and dispatch. */
  function storeFromFiber(rootFiber, limit) {
    return findInTree(rootFiber, limit, function (p) {
      var st = p.store;
      return st &&
        typeof st.getState === "function" &&
        typeof st.dispatch === "function"
        ? st
        : null;
    });
  }

  /** Toddle's Apollo client (ApolloProvider's), for the school's settings
      it already loaded. */
  function clientFromFiber(rootFiber, limit) {
    return findInTree(rootFiber, limit, function (p) {
      var c = p.client;
      return c && c.cache && typeof c.cache.extract === "function" ? c : null;
    });
  }

  /** Is this Toddle's store, with messaging in it? */
  function chatReady(state) {
    var login = state && state.login;
    return !!(
      login &&
      typeof login === "object" &&
      ("messagingChatId" in login || "isGlobalTrayEnabled" in login)
    );
  }

  /** The raw values of school settings in Toddle's Apollo cache, by the
      names the extension asks for: for each name, the first entry whose
      key ends with it, its `value` exactly as cached (capped). Reading
      only: what a value means is the extension's to say
      (src/toddle/school.ts). */
  function settingsIn(entries, names) {
    var out = {};
    if (!entries || typeof entries !== "object") return out;
    var keys = Object.keys(entries);
    for (var n = 0; n < names.length; n++) {
      var name = names[n];
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k.slice(-name.length) !== name) continue;
        var e = entries[k];
        if (!e || typeof e.value !== "string") continue;
        defineOwn(out, name, {
          value: e.value.slice(0, 1000),
          enumerable: true,
          writable: true,
          configurable: true,
        });
        break;
      }
    }
    return out;
  }

  /** The academic year in a Toddle request body, as Toddle sends it:
      academicYearIds: ["1"] / "1", or academicYearId: "1". */
  function yearInBody(body) {
    var m = String(body || "").match(
      /"academicYearIds?"\s*:\s*\[?\s*"?(\d{1,30})"?/,
    );
    return m ? m[1] : null;
  }

  /* The attributes src/features/attendance-now writes on a dashboard
     "Now:" line's host, read as they are (the extension builds the class
     and block from them: src/features/student-sidebar/page.ts). */
  var LINE_ATTRS = ["class", "title", "block", "time", "start", "end"];
  function lineAttrs(attr) {
    var out = {};
    for (var i = 0; i < LINE_ATTRS.length; i++) {
      var v = attr("data-tee-" + LINE_ATTRS[i]);
      defineOwn(out, LINE_ATTRS[i], {
        value: typeof v === "string" ? v.slice(0, 200) : "",
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }

  /* ================= Toddle's own icons ================= */

  /* Teachers look for the icons they know from Toddle, so the sidebar uses
     Toddle's: drawn live from Toddle's own icon module, which Toddle loads on
     every page. The extension ships none of Toddle's artwork. Where the
     module cannot be found the sidebar keeps its own glyphs.

     Safety: nothing from the page is parsed as markup. An icon component is
     called to get its element tree (Toddle's icons: a class wrapper whose
     render reads only its props, around memo(forwardRef(props => an <svg>
     and its <path>s))), and iconShape() keeps only SVG drawing elements and
     drawing attributes, with literal values; colours become currentColor.
     Which icons, by the names Toddle exports them under, is the extension's
     choice (src/toddle/shape.ts TODDLE_ICONS), sent with its request. The
     result is plain data, sent to the extension's half, which checks it
     again (src/toddle/shape.ts) and draws it itself. */
  var SVG_TAGS = {
    svg: 1,
    g: 1,
    path: 1,
    circle: 1,
    ellipse: 1,
    rect: 1,
    line: 1,
    polyline: 1,
    polygon: 1,
  };
  /* React prop name -> SVG attribute */
  var SVG_ATTRS = {
    viewBox: "viewBox",
    d: "d",
    fill: "fill",
    fillRule: "fill-rule",
    clipRule: "clip-rule",
    stroke: "stroke",
    strokeWidth: "stroke-width",
    strokeLinecap: "stroke-linecap",
    strokeLinejoin: "stroke-linejoin",
    cx: "cx",
    cy: "cy",
    r: "r",
    rx: "rx",
    ry: "ry",
    x: "x",
    y: "y",
    x1: "x1",
    y1: "y1",
    x2: "x2",
    y2: "y2",
    width: "width",
    height: "height",
    points: "points",
    transform: "transform",
    opacity: "opacity",
  };

  /** One attribute value, or null: literal numbers and plain drawing values
      only, never a reference (url(), a script). A colour becomes
      currentColor, so the icon takes the sidebar's colour. */
  function svgValue(attr, v) {
    if (typeof v === "number") return isFinite(v) ? String(v) : null;
    if (typeof v !== "string" || v.length > 4000) return null;
    if (/url\(|script:|[<>"]/i.test(v)) return null;
    if (attr === "fill" || attr === "stroke")
      return v === "none" ? "none" : "currentColor";
    return v;
  }

  /** The drawable shape of a React element tree: { tag, attrs, children },
      or null. Components (plain functions, forwardRef, memo) are called for
      their output; anything else is dropped. Pure: no document needed. */
  function iconShape(node, depth) {
    depth = depth || 0;
    if (depth > 16 || !node || typeof node !== "object") return null;
    if (Array.isArray(node)) return null;
    var type = node.type,
      props = node.props || {};
    try {
      if (typeof type === "function") {
        /* A class component: Toddle wraps every icon in one
           (WithSystemIcon), whose render() reads only this.props. Its
           render is called with the props alone, no constructor. */
        if (type.prototype && type.prototype.isReactComponent) {
          if (typeof type.prototype.render !== "function") return null;
          return iconShape(
            type.prototype.render.call({ props: props, state: null }),
            depth + 1,
          );
        }
        return iconShape(type(props), depth + 1);
      }
      if (type && typeof type === "object") {
        if (typeof type.render === "function")
          return iconShape(type.render(props, null), depth + 1);
        if (type.type)
          return iconShape({ type: type.type, props: props }, depth + 1);
        return null;
      }
    } catch {
      return null; // an icon that needs more than its props: not ours to draw
    }
    if (typeof type !== "string" || !SVG_TAGS[type]) return null;
    var attrs = {};
    Object.keys(props).forEach(function (k) {
      if (!SVG_ATTRS.hasOwnProperty(k)) return;
      var v = svgValue(SVG_ATTRS[k], props[k]);
      if (v !== null) attrs[SVG_ATTRS[k]] = v;
    });
    var kids = [].concat(props.children === undefined ? [] : props.children);
    var children = [];
    kids.forEach(function (c) {
      var shape = iconShape(c, depth + 1);
      if (shape) children.push(shape);
    });
    return { tag: type, attrs: attrs, children: children };
  }

  /** Toddle's icon exports, from its webpack module factories, or null.
      The factories' source is read to find the module that exports the
      icons (no other module is run); that one is then required. */
  function findIconExports(req) {
    if (typeof req !== "function" || !req.m || typeof req.m !== "object")
      return null;
    var ids = Object.keys(req.m);
    for (var i = 0; i < ids.length; i++) {
      var src;
      try {
        src = Function.prototype.toString.call(req.m[ids[i]]);
      } catch {
        continue;
      }
      if (
        src.indexOf("CloseOutlined:") === -1 ||
        src.indexOf("CopyOutlined:") === -1 ||
        src.indexOf("MultipleUsersOutlined:") === -1
      )
        continue;
      try {
        var ex = req(ids[i]);
        if (ex && typeof ex === "object" && ex.CloseOutlined) return ex;
      } catch {}
    }
    return null;
  }

  /** Every role's shape from Toddle's icon exports: { role: { name, shape } }
      for the roles Toddle has an icon for, by the names asked for
      ({ role: [export names] }; a role or name that is not a plain word is
      skipped). */
  var WORD = /^[A-Za-z][A-Za-z0-9]{0,60}$/;
  function iconShapes(ex, want) {
    var out = {};
    if (!want || typeof want !== "object") return out;
    Object.keys(want).forEach(function (role) {
      if (!WORD.test(role)) return;
      var names = Array.isArray(want[role]) ? want[role].slice(0, 4) : [];
      for (var i = 0; i < names.length; i++) {
        if (typeof names[i] !== "string" || !WORD.test(names[i])) continue;
        var Icon = null;
        try {
          Icon = ex[names[i]];
        } catch {}
        if (!Icon) continue;
        var shape = iconShape({ type: Icon, props: {} });
        if (shape && shape.tag === "svg" && shape.children.length) {
          out[role] = { name: names[i], shape: shape };
          return;
        }
      }
    });
    return out;
  }

  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__({
      profileLink: profileLink,
      personFromFiber: personFromFiber,
      studentIdFromFiber: studentIdFromFiber,
      ownerFromFiber: ownerFromFiber,
      FLAG_SELECTORS: FLAG_SELECTORS,
      classFromFiber: classFromFiber,
      nameFromLabel: nameFromLabel,
      studentFromHref: studentFromHref,
      settingsIn: settingsIn,
      yearInBody: yearInBody,
      chatActions: chatActions,
      storeFromFiber: storeFromFiber,
      chatReady: chatReady,
      clientFromFiber: clientFromFiber,
      lineAttrs: lineAttrs,
      rowBox: rowBox,
      onDashboard: onDashboard,
      textOf: textOf,
      iconShape: iconShape,
      iconShapes: iconShapes,
      findIconExports: findIconExports,
    });
    return;
  }

  /* ================= the private channel to the extension ================= */

  /* What this file uses to talk on the port, taken now, before any page
     script runs: a page script that later replaces MessagePort's or
     MessageEvent's methods does not see or change what is said here. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var portPost = uncurry(MessagePort.prototype.postMessage);
  var dataDesc = Object.getOwnPropertyDescriptor(
    MessageEvent.prototype,
    "data",
  );
  var dataOf = uncurry(dataDesc.get);
  /* oxlint-enable typescript/unbound-method */

  var PORT = null;
  /* src/content/channels.ts (build/content/start.js: the extension's isolated world, listed after this
     file in the manifest) dispatches this event once, synchronously, at
     document_start, before Toddle's own scripts run. The first port is the
     only one taken, and the listener goes after the first task either way,
     so a port offered later is never taken. This keeps out a script that
     arrives later, not one that was in this window first (a same-origin
     opener can be: SECURITY.md, "The honest limit"), so the sidebar checks
     everything it hears again (src/features/student-sidebar/page.ts). */
  function takePort(ev) {
    window.removeEventListener("tee-sidebar-port", takePort, true);
    var p = ev && ev.ports && ev.ports[0];
    if (PORT || !p) return;
    PORT = p;
    PORT.onmessage = hear;
  }
  window.addEventListener("tee-sidebar-port", takePort, true);
  setTimeout(function () {
    window.removeEventListener("tee-sidebar-port", takePort, true);
  }, 0);

  /* Every message carries the page's time: the sidebar shows "Now" by the
     same clock as the Attendance dashboard's (attendance-page.js). */
  function send(msg) {
    if (!PORT) return;
    defineOwn(msg, "at", {
      value: Date.now(),
      enumerable: true,
      writable: true,
      configurable: true,
    });
    try {
      portPost(PORT, msg);
    } catch {}
  }

  /* "Now" moves on with the clock. */
  setInterval(function () {
    if (ON) send({ t: "tick" });
  }, 30 * 1000);

  /* Whether the sidebar is on (its switch, the master switch, the licence
     and the page: never in the admin portal), as the extension decides it
     for one address and says on the port, with whether the panel can build
     a profile address there (PROGRAMME). Until it has said, off: Toddle's
     own behaviour. On another address than the one it decided for (Toddle
     is a single-page app: the extension decides again on every move), off
     until it says again. */
  var ON = false;
  var PATH = null;
  var PROGRAMME = false;
  function sidebarOn() {
    return ON && window.location.pathname === PATH;
  }

  function hear(ev) {
    var d = null;
    try {
      d = dataOf(ev);
    } catch {}
    if (!d || typeof d !== "object") return;
    if (d.t === "on") {
      ON = d.on === true && typeof d.path === "string";
      PATH = ON ? d.path : null;
      PROGRAMME = ON && d.programme === true;
      if (!ON) {
        openLabel = null;
        markFlags(null, "");
      }
    } else if (d.t === "flags") {
      markFlags(
        typeof d.id === "string" && /^\d{1,30}$/.test(d.id) ? d.id : null,
        typeof d.token === "string" && /^[0-9a-f]{32}$/.test(d.token)
          ? d.token
          : "",
      );
    } else if (d.t === "context?") {
      if (Array.isArray(d.settings)) {
        SETTING_NAMES = names(d.settings);
        HOLD_NAMES = Array.isArray(d.hold) ? names(d.hold) : SETTING_NAMES;
        ASKED = true;
      }
      send(context(typeof d.id === "string" ? d.id : null));
    } else if (d.t === "icons?") {
      send({
        t: "icons",
        shapes: toddleIcons(d.want),
        final: iconTries >= 3,
      });
    } else if (d.t === "chat") {
      var ok =
        sidebarOn() &&
        typeof d.id === "string" &&
        /^\d{1,30}$/.test(d.id) &&
        openToddleChat({ id: d.id, family: d.family === true });
      send({ t: "chatted", seq: d.seq, ok: !!ok });
    } else if (d.t === "popover") {
      var shown =
        sidebarOn() &&
        typeof d.id === "string" &&
        /^\d{1,30}$/.test(d.id) &&
        openToddlePopover(d.id);
      send({ t: "popped", seq: d.seq, ok: !!shown });
    }
  }

  /* ================= open on click, not on hover ================= */

  /* One sidebar, the extension's, everywhere: Toddle's own student popover
     is never opened while the sidebar is on. */
  [
    "mouseover",
    "mouseout",
    "pointerover",
    "pointerout",
    "focusin",
    "focusout",
  ].forEach(function (type) {
    window.addEventListener(
      type,
      function (e) {
        if (!sidebarOn()) return;
        /* the hover this half makes itself, for "Open in Toddle" */
        if (LET_THROUGH && e.target === LET_THROUGH) return;
        if (e.target && e.target.closest && e.target.closest(TRIGGER))
          e.stopImmediatePropagation();
      },
      true,
    );
  });

  function fiberOf(node) {
    var key = Object.keys(node).filter(function (k) {
      return k.indexOf("__reactFiber$") === 0;
    })[0];
    return key ? node[key] : null;
  }

  /* Who this avatar is, as React holds it: { id, type } or null. */
  function personOf(trigger) {
    var f = fiberOf(trigger);
    return f ? personFromFiber(f) : null;
  }

  /* "Open in Toddle" (the sidebar's flags): Toddle's own popover for a
     student shown on the page, which holds their flags with their links and
     documents. Toddle opens it on a hover of the student's photo, so that
     hover is made here, on Toddle's own element for that student (found by
     the id React keeps above it), and let through the block above. Only
     when the extension asks on its private port, after a person's click;
     nothing a page script could not do itself. false when the photo is not
     on the page. */
  var LET_THROUGH = null;
  /* The student whose popover this half last opened, and the popover
     element that appeared for them (catchPopover), to know that popover
     again (popoverOwner). Cleared when a reveal ends. */
  var POPPED = null;
  function triggerFor(id) {
    var all = document.querySelectorAll(TRIGGER);
    for (var i = 0; i < all.length; i++) {
      if (all[i].closest(OURS + ", " + POPUP)) continue;
      var who = personOf(all[i]);
      if (who && who.type === "student" && who.id === id) return all[i];
    }
    return null;
  }
  function openToddlePopover(id) {
    var t = triggerFor(id);
    if (!t) return false;
    try {
      t.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch {}
    var before = Array.prototype.slice.call(document.querySelectorAll(POPUP));
    POPPED = {
      id: id,
      el: null,
      name: nameKey(nameFromLabel(t.getAttribute("aria-label"))),
    };
    LET_THROUGH = t;
    try {
      ["pointerover", "pointerenter", "mouseover", "mouseenter"].forEach(
        function (type) {
          var Ctor =
            type.indexOf("pointer") === 0 && typeof PointerEvent === "function"
              ? PointerEvent
              : MouseEvent;
          t.dispatchEvent(
            new Ctor(type, {
              bubbles: type.slice(-5) === "over",
              cancelable: true,
              view: window,
            }),
          );
        },
      );
    } catch {
      return false;
    } finally {
      LET_THROUGH = null;
    }
    catchPopover(before);
    return true;
  }

  /* ================= one student's flags, while concealed ================= */

  /* While the teacher conceals student flags, the sidebar's "Show flags"
     (a person's click, in the extension's world) shows the open student's
     flags in Toddle's page too. The extension cannot read Toddle's React
     props; this half can, so it marks that student's flag elements with the
     reveal's token, and the extension's rule for that token alone uncovers
     them (src/features/flags/reveal.ts). Asked on the private port only;
     never on anything a page script sends.

     It fails closed: a flag is marked only when it can be tied to that
     student and no one else (flagOwner). Anything ambiguous, unknown or
     changing stays concealed. */

  /* Built-ins taken now, before any page script runs. */
  var Observer = window.MutationObserver;

  /** Every photo, avatar or profile link in a part of the page: the
      students it shows by id, and whether anything there is a person this
      half cannot tell (a photo whose props are out of reach, a member of
      staff, an avatar with no label, a profile link with no id). */
  function peopleIn(n) {
    var ids = [];
    var unsure = false;
    var add = function (id) {
      if (ids.indexOf(id) === -1) ids.push(id);
    };
    var photos = n.querySelectorAll(TRIGGER + ', [class*="Avatar__container"]');
    for (var i = 0; i < photos.length; i++) {
      var ph = photos[i];
      if (ph.closest(OURS)) continue;
      var trig = ph.matches(TRIGGER) ? ph : ph.closest(TRIGGER);
      /* an avatar inside a labelled photo is that photo */
      if (trig && trig !== ph && n.contains(trig)) continue;
      var who = trig ? personOf(trig) : null;
      if (who && who.type === "student") add(who.id);
      else unsure = true;
    }
    var links = n.querySelectorAll('a[href*="/student-profile/"]');
    for (var j = 0; j < links.length; j++) {
      if (links[j].closest(OURS)) continue;
      var id = studentFromHref(links[j].getAttribute("href"));
      if (id) add(id);
      else unsure = true;
    }
    return { ids: ids, unsure: unsure };
  }

  /** Does this part of the page hold another student flag, one that is not
      part of the flag being asked about (`group`, its outermost flag)? */
  function otherFlagIn(n, group) {
    var flags = n.querySelectorAll(FLAG_SELECTORS.join(","));
    for (var i = 0; i < flags.length; i++)
      if (!group.contains(flags[i]) && !flags[i].contains(group)) return true;
    return false;
  }

  /** More than one child with something in it: a row of several things,
      past which a container is no longer about one row. */
  function busy(n) {
    var full = 0;
    for (var c = n.firstElementChild; c; c = c.nextElementSibling)
      if (
        c.children.length ||
        /\S/.test(c.textContent) ||
        /^(IMG|SVG|svg|CANVAS|VIDEO)$/.test(c.tagName)
      )
        if (++full > 1) return true;
    return false;
  }

  /** The flag's own row: climbing from it (six levels at most, never out
      of Toddle's popover or past the first container that holds more than
      one thing), the first container that shows a person. One student, and
      no other flag and nothing unknown there: that student. */
  function rowOwner(el, group) {
    var n = group.parentElement,
      from = group;
    for (
      var depth = 0;
      n && depth < 6;
      from = n, n = n.parentElement, depth++
    ) {
      if (n === document.body || n === document.documentElement) return NOBODY;
      var seen = peopleIn(n);
      if (seen.unsure || seen.ids.length > 1) return UNSURE;
      if (otherFlagIn(n, group)) return UNSURE;
      if (seen.ids.length === 1) {
        for (var c = n.firstElementChild; c; c = c.nextElementSibling)
          if (
            c !== from &&
            c.tagName === from.tagName &&
            c.className === from.className
          )
            return UNSURE;
        return { kind: "student", id: seen.ids[0] };
      }
      if (n.matches(POPUP) || busy(n)) return NOBODY;
    }
    return NOBODY;
  }

  /* The outermost flag element around (or at) el. */
  function flagGroup(el) {
    var group = el;
    var sel = FLAG_SELECTORS.join(",");
    for (var n = el.parentElement; n; n = n.parentElement)
      if (n.matches(sel)) group = n;
    return group;
  }

  /** The student a flag in Toddle's student popover is about: the
      popover's own props (ownerFromFiber), else the very popover element
      this half opened for "Open in Toddle" for that student (POPPED.el:
      the one that appeared right after, never one found by its name).
      Both, if both say: they must agree. null otherwise. */
  function popoverOwner(el, popup) {
    var f = fiberOf(el);
    var o = f ? ownerFromFiber(f) : NOBODY;
    if (o.kind === "unknown") return null;
    var opened = POPPED && POPPED.el === popup ? POPPED.id : null;
    if (o.kind === "student") return !opened || opened === o.id ? o.id : null;
    /* no props to go on: the popover this half opened, and only while it is
       the one popover on the page (another student's, come first, could
       have been taken for it) */
    return opened && document.querySelectorAll(POPUP).length === 1
      ? opened
      : null;
  }

  /** The student a flag on the page belongs to, or null when that cannot be
      told for sure. Its own props (ownerFromFiber) and its row (rowOwner)
      must agree, and the row must show that student: props alone, from a
      component that may wrap a whole list, are never enough. With no props
      to go on, the row alone, when it shows that one student and is a row,
      not a list of them. */
  function flagOwner(el) {
    var popup = el.closest(POPUP);
    if (popup) return popoverOwner(el, popup);
    var group = flagGroup(el);
    var f = fiberOf(el);
    var byProps = f ? ownerFromFiber(f) : NOBODY;
    if (byProps.kind === "unknown") return null;
    var byRow = rowOwner(el, group);
    if (byRow.kind === "unknown") return null;
    if (byProps.kind === "student")
      return byRow.kind === "student" && byRow.id === byProps.id
        ? byProps.id
        : null;
    return byRow.kind === "student" ? byRow.id : null;
  }

  /* The reveal in force: { id, token }, or null. While there is one, every
     change to the page marks again, before it is drawn: a row React reuses
     for another student (sorting, paging, a list that scrolls) loses its
     mark at once. */
  var REVEAL = null;
  var watching = null;
  function watch(on) {
    if (on && !watching && typeof Observer === "function") {
      watching = new Observer(function () {
        if (REVEAL) applyMarks();
      });
      watching.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["class", "aria-label", "href", "title", "src"],
      });
    } else if (!on && watching) {
      watching.disconnect();
      watching = null;
    }
  }

  /* Mark the flags of student `id` with `token`, and no others; with no
     id, unmark every flag and stop watching. Only while the sidebar is on. */
  function markFlags(id, token) {
    REVEAL = id && token && sidebarOn() ? { id: id, token: token } : null;
    if (!REVEAL) POPPED = null; // a reveal ended: the next starts afresh
    watch(!!REVEAL);
    applyMarks();
  }

  function applyMarks() {
    if (REVEAL && !sidebarOn()) REVEAL = null;
    var want = REVEAL ? REVEAL.id : null;
    var token = REVEAL ? REVEAL.token : "";
    var stale = document.querySelectorAll("[" + FLAG_ATTR + "]");
    for (var i = 0; i < stale.length; i++)
      if (!want || stale[i].getAttribute(FLAG_ATTR) !== token)
        stale[i].removeAttribute(FLAG_ATTR);
    if (!want) return watch(false);
    var flags = document.querySelectorAll(FLAG_SELECTORS.join(","));
    for (var j = 0; j < flags.length; j++) {
      var el = flags[j];
      if (el.closest(OURS)) continue;
      var mine = false;
      try {
        mine = flagOwner(el) === want;
      } catch {}
      if (mine) {
        if (el.getAttribute(FLAG_ATTR) !== token)
          el.setAttribute(FLAG_ATTR, token);
      } else if (el.hasAttribute(FLAG_ATTR)) el.removeAttribute(FLAG_ATTR);
    }
  }

  /* Which popover is the one "Open in Toddle" opened: the first that
     appears after the hover this half makes (none that was there before),
     within a few seconds. Anything else is never that student's. */
  var catching = null;
  /* A new popover is the one this half's hover brought up only if it names
     the student whose photo was hovered: another student's, appearing
     first (a hover elsewhere), is never taken for it. No name to read on
     either side: not taken (no reveal there). */
  function sameName(popup, mine) {
    if (!mine || !mine.name) return false;
    var n = popup.querySelector('[class*="BasicAccessPoint__name"]');
    return !!n && nameKey(n.textContent) === mine.name;
  }

  function catchPopover(before) {
    if (catching) catching.disconnect();
    catching = null;
    var mine = POPPED;
    var take = function () {
      var all = document.querySelectorAll(POPUP);
      for (var i = 0; i < all.length; i++)
        if (before.indexOf(all[i]) === -1 && sameName(all[i], mine)) {
          if (POPPED === mine) mine.el = all[i];
          return true;
        }
      return false;
    };
    if (take() || typeof Observer !== "function") return;
    var obs = new Observer(function () {
      if (POPPED !== mine || take()) {
        obs.disconnect();
        if (catching === obs) catching = null;
        if (REVEAL) applyMarks();
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    catching = obs;
    setTimeout(function () {
      obs.disconnect();
      if (catching === obs) catching = null;
    }, 5000);
  }

  /* The label of the avatar last opened, to find its dashboard row again. */
  var openLabel = null;
  function currentTrigger() {
    if (!openLabel) return null;
    var all = document.querySelectorAll(TRIGGER);
    for (var i = 0; i < all.length; i++)
      if (all[i].getAttribute("aria-label") === openLabel) return all[i];
    return null;
  }

  function lineOf(el) {
    return lineAttrs(function (a) {
      return el.getAttribute(a);
    });
  }

  /* A cell's words, spaced: "Block 1" and "8:30 - 9:50 am" sit in
     separate elements, and textContent would run them into "18:30". */
  function textOf(cell) {
    var parts = [];
    var walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) parts.push(walker.currentNode.nodeValue);
    return parts.join(" ").replace(/\s+/g, " ").trim();
  }

  /* The words of each cell of a dashboard row (the Periods tab): the
     extension's world finds the block in them (its time range). */
  function cellsOfRow(trigger) {
    var tr = trigger.closest("tr");
    if (!tr) return [];
    var out = [];
    for (var i = 0; i < tr.cells.length && i < 20; i++)
      out.push(textOf(tr.cells[i]).slice(0, 200));
    return out;
  }

  /* An avatar: the student, or a member of staff (their row's class, in its
     block; or just them). `now`: the "Now:" line under a student's name was
     clicked, so their class opens too. */
  function openTrigger(trigger, who, now) {
    openLabel = trigger.getAttribute("aria-label");
    var name = nameFromLabel(openLabel);
    if (who.type === "student") {
      send({
        t: "open",
        who: who,
        name: name,
        href: "",
        now: now ? lineOf(now) : null,
      });
      return;
    }
    var f = fiberOf(trigger);
    var cls = f && classFromFiber(f);
    send({
      t: "open",
      who: who,
      name: name,
      cls: cls || null,
      cells: cls ? cellsOfRow(trigger) : [],
    });
  }

  /* A student from a profile link, a list, or the gradebook. `href`, when
     the click came from a profile link, is that link's own address: the one
     route to the real profile that works in every part of Toddle. */
  function openStudent(id, name, href) {
    openLabel = "Show profile details for " + (name || "");
    var who = { id: String(id) };
    who.type = "student"; // (not an action: the store hears only chatActions)
    send({
      t: "open",
      who: who,
      name: String(name || "").slice(0, 200),
      href: href || "",
      now: null,
    });
  }

  /* A click on a student's photo or initials in a list whose component
     carries `studentList` (the class portfolio's): the student is the one
     the row names. The photo is the row's first small square or round
     picture (an img, or an element 30px or less with rounded corners), or
     the small wrapper around it. Anything else in the row is Toddle's. */
  function listStudent(target) {
    if (target.closest(OURS + ", " + POPUP)) return null;
    var f = null;
    for (var n = target; n && n !== document.body && !f; n = n.parentElement)
      f = fiberOf(n);
    for (var depth = 0; f && depth < 40; f = f.return, depth++) {
      var p = propsOf(f);
      if (!p) continue;
      /* a row's own student: `student`, or an item that says it is one */
      var direct =
        studentIn(p.student) ||
        (p.item && String(p.item.userType).toLowerCase() === "student"
          ? studentIn(p.item)
          : null);
      if (Array.isArray(p.studentList) && p.studentList.length) {
        var hit = byRow(target, p.studentList);
        if (!hit || !onPhoto(target, hit.row)) return null;
        /* named as Toddle names students: "Last, First" */
        return {
          id: hit.student.id,
          name: hit.student.flipped || hit.student.name,
        };
      }
      if (direct) return null; // a row with its own student but no list: not this case
    }
    return null;
  }

  function small(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.width <= 30 && r.height > 0 && r.height <= 30;
  }
  function isPhoto(el) {
    if (!small(el)) return false;
    if (el.tagName === "IMG") return true;
    var cs = getComputedStyle(el);
    return parseFloat(cs.borderTopLeftRadius) > 0;
  }
  /* Is the click on the row's first photo (or its small wrapper)? */
  function onPhoto(target, row) {
    var all = row.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      if (!isPhoto(all[i])) continue;
      var media = all[i];
      var wrap =
        media.parentElement &&
        media.parentElement !== row &&
        media.parentElement.getBoundingClientRect().width <= 34
          ? media.parentElement
          : media;
      return wrap.contains(target);
    }
    return false;
  }
  function studentIn(o) {
    if (!o || typeof o !== "object" || !/^\d{1,30}$/.test(String(o.id)))
      return null;
    if (o.userType && String(o.userType).toLowerCase() !== "student")
      return null;
    var first = String(o.firstName || "").trim(),
      last = String(o.lastName || "").trim();
    var name = String(o.name || o.fullName || first + " " + last).trim();
    return {
      id: String(o.id),
      name: name,
      flipped: last && first ? last + ", " + first : "",
    };
  }
  /* The row is the smallest element around the click that names one
     student of the list, and only one. */
  function byRow(el, list) {
    var students = list.map(studentIn).filter(Boolean);
    for (var n = el; n && n !== document.body; n = n.parentElement) {
      var text = n.textContent.replace(/\s+/g, " ");
      var hits = students.filter(function (s) {
        return (
          (s.name && text.indexOf(s.name) !== -1) ||
          (s.flipped && text.indexOf(s.flipped) !== -1)
        );
      });
      if (hits.length === 1) return { student: hits[0], row: n };
      if (hits.length > 1) return null;
    }
    return null;
  }

  /** Is there anything to open that beats Toddle's own click? The test is
   * "can the teacher still get to the real profile from inside the panel",
   * not "is the data loaded": a click is never swallowed unless the panel
   * will offer a way onward. */
  function canOpenPanel(studentId, knownHref) {
    return !!studentId && (PROGRAMME || profileLink(knownHref));
  }

  /* A dashboard row's avatar-and-name box around an avatar (rowBox), or
     null. */
  function dashBox(trigger) {
    try {
      return rowBox(trigger, onDashboard(window.location.pathname));
    } catch {
      return null;
    }
  }

  /* The avatar of the dashboard row whose avatar-and-name box holds `el`
     (its name, or the extension's lines under it), or null: the one avatar
     in el's table cell, when its box holds el. */
  function dashTrigger(el) {
    var dash = el.closest(DASH);
    if (dash) return dash.querySelector(TRIGGER);
    var cell = el.closest(CELL);
    var all = cell ? cell.querySelectorAll(TRIGGER) : [];
    if (all.length !== 1) return null;
    var box = dashBox(all[0]);
    return box && box.contains(el) ? all[0] : null;
  }

  /* Never ours: a row's own controls. */
  var CONTROLS =
    'input,select,textarea,[role=checkbox],[role=menu],[role=menuitem],[role=switch],[contenteditable="true"]';

  window.addEventListener(
    "click",
    function (e) {
      var target = e.target && e.target.closest ? e.target : null;
      if (!target || !sidebarOn()) return;
      /* A modified or middle click keeps Toddle's own behaviour (the
         profile, a new tab); so does anything of the extension's own (the
         panel, in its shadow root) or in Toddle's popover, and any form
         control or menu. */
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (target.closest(POPUP)) return;
      var ours = target.closest(OURS);
      if (ours && !(ours.matches(DASH_LINES) && dashTrigger(ours))) return;
      if (target.closest(CONTROLS)) return;
      /* A student's flags, anywhere (the Excusals tab has them inside the
         avatar-and-name box): Toddle's own popover, never ours. */
      if (target.closest(FLAG_SELECTORS.join(","))) return;
      var trigger = target.closest(TRIGGER);
      /* On the dashboard's tabs (Students, Excusals) the name beside the
         avatar opens it too, instead of going to the profile: only inside
         that one avatar-and-name box, nothing else in the row. */
      var byName = false;
      if (!trigger) {
        trigger = dashTrigger(target);
        byName = !!trigger;
      }
      /* A profile link with Toddle's avatar in it: the avatar's student. */
      var around = !trigger && target.closest('a[href*="/student-profile/"]');
      if (around && around.querySelector(TRIGGER))
        trigger = around.querySelector(TRIGGER);
      /* A student list's avatar (the class portfolio's): the student from
         the list's own props. The row itself keeps Toddle's behaviour. */
      if (!trigger) {
        var listed = listStudent(target);
        if (listed && canOpenPanel(listed.id, "")) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return openStudent(listed.id, listed.name, "");
        }
      }
      if (!trigger) {
        /* A student's name that links to their profile, anywhere. */
        var link = target.closest('a[href*="/student-profile/"]');
        var id = link && studentFromHref(link.getAttribute("href"));
        if (!id) return;
        if (
          target.closest("button") &&
          !link.contains(target.closest("button"))
        )
          return;
        /* A link is a way out of the page: taken over only while the panel
           can offer the profile in its place. */
        var linkHref = link.getAttribute("href");
        if (!canOpenPanel(id, linkHref)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        return openStudent(
          id,
          link.textContent.replace(/\s+/g, " ").trim(),
          linkHref,
        );
      }
      var who = personOf(trigger);
      /* Without an id from React there is nothing to show: Toddle's own
         click stands (its hover stays blocked). */
      if (!who) return;
      if ((byName || trigger.closest(DASH)) && who.type !== "student") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      /* "Now: <class>" under a name: that student, in the class view. */
      openTrigger(trigger, who, target.closest(NOW_LINE));
    },
    true,
  );

  /* The gradebook's student column is drawn on a canvas:
     src/page-world/gradebook-grid.js says which student a click there was on, through
     its private handle, taken now and removed from window before any page
     script runs (it is listed earlier at document_start). Nothing is heard
     on the window. Only a numeric id. */
  try {
    if (CLICKS && typeof CLICKS.use === "function")
      CLICKS.use(sidebarOn, function (id, name) {
        if (!/^\d{1,30}$/.test(String(id)) || !sidebarOn()) return;
        openStudent(
          String(id),
          typeof name === "string" ? name.slice(0, 200) : "",
          "",
        );
      });
  } catch {}

  /* ================= what only the page holds ================= */

  /* queries.js's check, as it was when this file loaded; a request's
     address as one plain string (a string, or a real Request's url). */
  var GATE = Object.getOwnPropertyDescriptor(
    window,
    "__TEE_QUERIES_UNTRUSTED__",
  )
    ? null
    : window.TEEQueries || null;
  var ReqCtor = typeof Request === "function" ? Request : null;
  function requestUrl(input) {
    var raw =
      typeof input === "string"
        ? input
        : ReqCtor && input instanceof ReqCtor
          ? input.url
          : "";
    try {
      return raw ? new URL(raw, window.location.href).href : "";
    } catch {
      return "";
    }
  }

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      var url = requestUrl(input);
      /* Which academic year Toddle is showing, from its own requests: the
         sidebar's "Now" asks for that year's timetable. */
      if (
        init &&
        typeof init.body === "string" &&
        GATE &&
        GATE.isToddleGraphql(url)
      ) {
        var year = yearInBody(init.body);
        if (year) rememberYear(year);
      }
    } catch {}
    return origFetch.apply(this, arguments);
  };

  /* The year as Toddle last asked for it on this page, or null. Said as
     soon as it is seen, panel open or not: the extension keeps it between
     pages (src/features/student-sidebar/page.ts keptYear). */
  var YEAR = null;
  function rememberYear(y) {
    if (YEAR === y) return;
    YEAR = y;
    send({ t: "year", year: y });
    /* the extension may be waiting for it; a context only once it has
       said which settings to read (a context before that would carry
       none, and wipe what it already knows) */
    if (openLabel && ASKED) send(context(null));
  }

  function reactRoot() {
    var rootEl = document.getElementById("root");
    if (!rootEl) return null;
    var key = Object.keys(rootEl).filter(function (k) {
      return k.indexOf("__reactContainer$") === 0;
    })[0];
    return key ? rootEl[key] : null;
  }

  var STORE = null;
  function toddleStore() {
    if (STORE) return STORE;
    STORE = storeFromFiber(reactRoot(), 3000);
    return STORE;
  }

  function chatNow() {
    try {
      var st = toddleStore();
      return !!st && chatReady(st.getState());
    } catch {
      return false;
    }
  }

  /* Only ever called for the extension, on its private port, after a
     person's click on one of its message buttons. */
  function openToddleChat(user) {
    if (!chatNow()) return false;
    var st = toddleStore();
    chatActions(user.id, user.family).forEach(function (action) {
      st.dispatch(action);
    });
    return true;
  }

  /* The school's settings in Toddle's Apollo cache, raw, by the names the
     extension asks for (which timetable, the additional fields' labels).
     Read without a request: Toddle's cache is read again at most every few
     seconds until one of the settings the extension says complete the read
     (`hold`: the fields' labels) is found, then every minute. */
  var SETTING_NAMES = [];
  var HOLD_NAMES = [];
  var ASKED = false; // the extension has said which settings to read
  /* at most 20 plain names: letters, digits, dots, colons */
  function names(list) {
    var out = [];
    for (var i = 0; i < list.length && out.length < 20; i++)
      if (typeof list[i] === "string" && /^[\w.:]{1,80}$/.test(list[i]))
        out.push(list[i]);
    return out;
  }
  var SETTINGS = { at: 0, found: false, raw: {}, asked: "" };
  function schoolSettings() {
    var asked = SETTING_NAMES.join("|");
    if (asked === SETTINGS.asked) {
      if (SETTINGS.found && Date.now() - SETTINGS.at < 60000)
        return SETTINGS.raw;
      if (Date.now() - SETTINGS.at < 3000) return SETTINGS.raw;
    }
    SETTINGS.at = Date.now();
    SETTINGS.asked = asked;
    try {
      var client = clientFromFiber(reactRoot(), 3000);
      var entries = client ? client.cache.extract() : null;
      SETTINGS.raw = settingsIn(entries, SETTING_NAMES);
      /* found: one of them holds more than quotes and space */
      SETTINGS.found = HOLD_NAMES.some(function (n) {
        return (
          Object.prototype.hasOwnProperty.call(SETTINGS.raw, n) &&
          /[^\s"]/.test(SETTINGS.raw[n])
        );
      });
    } catch {}
    return SETTINGS.raw;
  }

  /* The "Now:" line in the open student's dashboard row, if there is one. */
  function dashboardLine() {
    var t = currentTrigger();
    var box = t && dashBox(t);
    var line = box && box.querySelector(NOW_LINE);
    return line ? lineOf(line) : null;
  }

  function context(id) {
    return {
      t: "context",
      id: id,
      year: YEAR,
      school: schoolSettings(),
      chat: chatNow(),
      dash: dashboardLine(),
    };
  }

  /* Toddle's icons on the page. Toddle's webpack runtime runs the callback
     of any chunk pushed onto its chunk list with its module loader: one
     pushed here borrows it. Looked for three times at most. */
  var iconsFound = null;
  var iconTries = 0;
  function toddleIcons(want) {
    if (iconsFound) return iconsFound;
    if (iconTries >= 3) return null; // not on this page: the extension's glyphs stand
    iconTries++;
    try {
      var chunks = window.webpackChunktoddle_web;
      if (!chunks || typeof chunks.push !== "function") return null;
      var req = null;
      chunks.push([
        ["tee-icons-" + iconTries],
        {},
        function (r) {
          req = r;
        },
      ]);
      var ex = findIconExports(req);
      iconsFound = ex ? iconShapes(ex, want) : null;
    } catch {
      iconsFound = null;
    }
    return iconsFound;
  }
})();
