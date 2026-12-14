# Rebuild plan: from proof of concept to Mzizi

The extension works, and its tests prove it. It was built as a proof of
concept: about 13,400 lines of hand-written JavaScript, with the student
sidebar alone at 3,300 lines and styles held as strings in code. Each feature
checks its own switches and licence its own way, which is how the 0.8.4 code
review found three bugs in exactly those checks.

This plan rebuilds it as a Mzizi application: every feature a component,
every layer where Mzizi puts it, with error boundaries and resilience
throughout. It ships the way every change does: **each step is its own pull
request into `staging`**, with its notes under Unreleased in the changelog;
each merged step is **tagged as a patch** on merge, an official GitHub
release to load unpacked (patches do not go to the Chrome Web Store), and
the minor (0.9.0) is released from `staging` to `main`, and to the store,
once the rebuild is ready for teachers.

## Status

| Step                                         | State                                                                                                            |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1. Foundation (first in `app/`)              | Done                                                                                                             |
| 2. Extension pages: menu, licence, welcome   | Done: in the package, built into `build/src/pages/`                                                              |
| 3. Pilot inside Toddle: the flags switch     | Done: in the package as `build/content/toddle.js`                                                                |
| 4. Student sidebar and teacher group         | Done: `src/features/student-sidebar/`                                                                            |
| 5. Gradebook                                 | Done: `src/features/gradebook/`                                                                                  |
| 6. Home page: My classes, teacher names      | Done: `src/features/my-classes/`, `src/features/teacher-names/`                                                  |
| 7. Attendance dashboard (Students, Excusals) | Done: `src/features/attendance-now/`, `src/features/attendance-excusals/` (Excusals captured from the real page) |
| 8. Flags' page-world half                    | Done: `src/page-world/flags-page.js` is the canvas transform alone                                               |
| Trim the page halves (below)                 | Done ([#42][i42])                                                                                                |
| 9. `app/` moves into `src/`                  | Done: `src/page-world/` for the page-world halves, the rest of `src/` beside it                                  |

So today the toolbar menu, the licence page, the welcome page, the flags
switch in Toddle's header, the student sidebar with its teacher group, the
gradebook (its canvas patch in `src/page-world/gradebook-grid.js`), the home page's My
classes and teacher names, and the Attendance dashboard's details are React
on Mzizi's components and Toddle's tokens. Steps 1 to 7 are in the
`staging` patch releases (`v0.8.4` onwards, GitHub releases to load
unpacked); none of it is on `main` or in the Chrome Web Store yet. The
owner's rule (6 October 2026): **the rebuild is 100% complete before it is
released to `main`** as 0.9.0. What "complete" means, and the audit of
`src/`, is tracked in [#42][i42]. [architecture.md](architecture.md) shows
which file runs where.

[i42]: https://github.com/nyuchi/toddle-enhancement-extension/issues/42

## What the extension is

It makes Toddle work for the teacher in front of a class, without changing
Toddle. Every feature does one of four things:

| Theme                | Features                                                      |
| -------------------- | ------------------------------------------------------------- |
| **See more**         | Gradebook columns per criterion, grade-scale badges, CSV      |
| **Find faster**      | Student sidebar, My classes, teacher names                    |
| **Protect the room** | Concealing student flags while the screen is shown to a class |
| **Reach people**     | The class's teachers to email; Toddle's chat with one person  |

Read only, in the teacher's own browser, nothing sent anywhere. That promise
is what schools buy, and the rebuild keeps it unchanged.

## Decisions

1. **Inside Toddle, Toddle's tokens; on the extension's own pages, Mzizi
   with the Nyuchi brand.** Mzizi's N1 (tokens) is its declared swap seam.
   What the extension draws inside Toddle's pages (`build/content/toddle.js`:
   the sidebar, the gradebook tools, the attendance lines, the flags switch)
   fills N1 with Toddle's design tokens, so it looks like Toddle. The
   extension's own pages (the toolbar menu, the welcome page and the licence
   page) are a Nyuchi product's pages: Mzizi's tokens as published, with the
   Nyuchi brand overlay (`data-brand="nyuchi"`, Nyuchi gold for primary
   actions and active states), from `src/tokens/mzizi-globals.css`, the
   registry's copy-in stylesheet (owner, 6 October 2026). N2 to N8 are Mzizi
   as published.
2. **React + shadcn, from the Mzizi registry.** Mzizi's components install as
   shadcn registry items (`npx shadcn@latest add https://api.mzizi.dev/v1/ui/<name>`).
   Mzizi leads new work in Rust (Mzizi Roots, Dioxus); for a browser extension
   that mounts inside Toddle's React app, React is the lighter and proven
   path. If Mzizi Roots gains an extension target, the feature contracts
   below carry over unchanged.
3. **Observability stays on the machine.** Mzizi's harness `log` normally
   reports to Mzizi's observability. In the extension it writes to a local
   ring buffer only; a teacher can copy it into a feedback message. Nothing
   is sent, which keeps the closed loop (test/closed-loop.test.mjs) true.

## N1 tokens: Toddle, through shadcn's names

Toddle sets its tokens as CSS variables on `:root`. Custom properties inherit
into a shadow root, so a component mounted on a Toddle page reads Toddle's
live values. This bridge is for Toddle's pages only: the extension's own
pages (menu, licence, welcome) do not load it, and wear Mzizi's tokens with
the Nyuchi brand instead (decision 1). The few extra names the shared
components read (`--border-subtle`, `--switch-on`, `--link`) are answered
from Mzizi in that file's LOCAL OVERRIDES block.

The bridge maps the semantic names Mzizi and shadcn components use onto
Toddle's, once, in `src/tokens/toddle.css`, with a fallback value for each.
No component names a Toddle variable or a colour directly
(`src/tokens/toddle.test.ts` holds that).

| shadcn / Mzizi        | Toddle                                                |
| --------------------- | ----------------------------------------------------- |
| `--background`        | `--surface-primary-enabled`                           |
| `--foreground`        | `--text-primary`                                      |
| `--muted`             | `--surface-secondary-enabled`                         |
| `--muted-foreground`  | `--text-secondary`                                    |
| `--accent`            | `--surface-primary-hover`                             |
| `--border`, `--input` | `--border-primary`                                    |
| `--ring`              | `--interactive-secondary`                             |
| `--primary`           | `--interactive-primary`                               |
| `--destructive`       | `--text-semantic-error`                               |
| `--radius`            | `--radius-container-small`                            |
| spacing scale         | `--space-4` … `--space-24`                            |
| type scale            | `--font-size-*`, `--line-height-*`, `--font-weight-*` |

Values Toddle sets per school or per level (grade-scale colours, attendance
colours) are data, read from Toddle at run time, never tokens.

## The layers

| Node              | In the extension                                                                                                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **N1 tokens**     | `src/tokens/`: Toddle's variables and the bridge above.                                                                                                                                                                                                                                                       |
| **N2 primitives** | shadcn components from the Mzizi registry, in `src/components/ui/`, untouched except where marked. Installed: Badge, Button, Card (each module in the toolbar menu), Input, Label, NativeSelect, Skeleton, Switch, Textarea. Still to add as features need them: Checkbox, Sheet (the sidebar), Dialog, Tabs. |
| **N3 brand**      | One folder per feature, each component logging through `src/lib/observability.ts`, each with a `data-slot`.                                                                                                                                                                                                   |
| **N4 safety**     | `toddle/queries.ts`: the exact-match query allow-list (today's `queries.js`), and a shape check of every Toddle answer before any component sees it (not built yet). Text from Toddle is only ever rendered as text.                                                                                          |
| **N5 resilience** | A `SectionErrorBoundary` around every feature mount. Timeouts and one retry around every Toddle request, and a circuit breaker per query. A feature that fails gives Toddle's own screen back; it never takes Toddle down.                                                                                    |
| **N6 pages**      | The toolbar menu, licence page and welcome page: composition of N2 and N3 only.                                                                                                                                                                                                                               |
| **N7 shell**      | On Toddle: one shadow-root mount per feature, created by the feature runtime. On the extension's pages: one layout.                                                                                                                                                                                           |
| **N8 assurance**  | The local log buffer (`src/lib/observability.ts`) and error events from `SectionErrorBoundary`. "Copy diagnostics" in the menu is planned; the report function exists.                                                                                                                                        |

## A feature is a module

Every feature lives in `src/features/<id>/` and declares itself once, in
`src/features/registry.ts`. The plan's shape:

```ts
export const feature = defineFeature({
  id: "student-sidebar",
  title: "Student sidebar",
  tier: "licensed",            // or "free"
  defaultOn: true,
  pages: [/\/platform\/\d+\//, /\/attendance-dashboard/],
  needs: ["getStudentDetails", "getTimetableWidgetEnrolledPeriods", "getStudentHomeroomAdvisors"],
  mount: SidebarMount,          // the React root for this feature
});
```

One feature registry reads these declarations and is the only place that
decides whether a feature runs (`shouldRun()` in `src/features/define.ts`):
the master switch, the feature's own switch, its licence tier, and the
page.

Built so far: the registry declares every feature, with `switch` naming its
key in `src/lib/settings.ts` (`mount` is not part of the declaration yet). Tests
hold the declarations, the menu's switches, the query allow-list and
[data-schema.md](data-schema.md) together
(`src/features/registry.test.ts`, `test/data-fields.test.mjs`). The plan is
to generate the menu's switches, the licence gating and that document from
the declarations as each feature moves, so they cannot drift from the code.

| Feature module      | Today                                                            |
| ------------------- | ---------------------------------------------------------------- |
| `gradebook-columns` | moved (step 5); the canvas patch in `gradebook-grid.js`          |
| `gradebook-csv`     | moved (step 5)                                                   |
| `student-sidebar`   | moved (step 4); its page half `student-sidebar.js`               |
| `teacher-group`     | moved (step 4), inside the sidebar                               |
| `my-classes`        | `src/features/my-classes/` (rebuilt), `courses-page.js`          |
| `teacher-names`     | `src/features/teacher-names/` (rebuilt), `courses-page.js`       |
| `attendance-now`    | moved (step 7); its page half `attendance-page.js`, capture only |
| `flags`             | moved (step 8); its canvas half `flags-page.js`, and `flags.css` |

## Two worlds, and what goes where

The page Toddle runs in is not ours: any script on it can see and change
what runs there. So the rebuild moves all UI out of it.

- **Isolated world**: every React component, the feature runtime,
  settings and licence. Mounted in shadow roots, so neither
  Toddle's CSS nor ours can leak across.
- **Page world**: only what needs the page itself, kept small and with no
  UI: the fetch hook and query channel, reading React props for a student's
  id, and the gradebook grid patch (a canvas renderer, not React).

The student sidebar's whole UI ran in the page world until step 4. Moving it
out was a security improvement as well as a cleanup: what the page world cannot promise is set out in
[security-review.md](security-review.md#what-the-page-world-cannot-promise).

## Toddle adapters

Everything that depends on Toddle's internals will live in `src/toddle/`
(not created yet; today these are spread through `src/`): the
queries and their schemas, DOM selectors, React-prop readers, and the grid
patch. When Toddle changes something, one file changes. The stand-in Toddle
in `e2e/toddle.mjs` is the contract those adapters are tested against.

## Tooling

TypeScript throughout, built and checked with **Vite+** (`vite-plus`), the
org's standard toolchain: `vp check` (format, lint, type check) and `vp test`
already run on every pull request through the org's workflows. WXT was the
first idea; Vite+ needs no second build system, and `vite` is aliased to
Vite+'s core in `package.json` `overrides`, as Vite+ documents, so plugins and
tests share one copy. React 19, Tailwind v4 reading the N1 tokens, Radix
through Mzizi's components. No validation library is installed (an unused
one was removed in the 6 October security review): pick one, or write the
checks by hand, when step 4 first reads a Toddle answer in `app/`. The
existing guardrails carry over and are rewritten as needed: the closed-loop
and security tests, the `innerHTML` allow-list (React renders text by
default, so the allow-list should shrink to nothing), and the end-to-end
suite.

## Decided: Toddle sizes inside Toddle

Mzizi's primitives carry Mzizi's geometry in their classes, not in tokens:
56px pill buttons, a 48px minimum touch target. Toddle's own controls are 28
to 36px with 4 to 6px corners, and a token swap does not change classes. So the
Button carries one local change from Mzizi's registry copy: three **Toddle
sizes** for buttons drawn inside a Toddle page.

| Size          | Height      | Corners                                   |
| ------------- | ----------- | ----------------------------------------- |
| `toddle`      | 36px        | `--radius-control` (Toddle's 36px radius) |
| `toddle-sm`   | 32px        | `--radius-control-sm`                     |
| `toddle-icon` | 28px square | `--radius-control-icon` (4px)             |

They go below Mzizi's 48px floor and stay above WCAG 2.2's target-size
minimum (24px). The radius comes from N1, and the change is marked in the
component and tested (`src/components/ui/button.test.tsx`). The extension's
own pages use Mzizi's sizes. Any other primitive that needs a Toddle size
gets the same treatment: a marked, tested local size, its values from N1.

## Order of work

Each step below is one pull request into `staging`, and can be tagged as a
patch for testing. The end-to-end suite stays green at every step:
each feature is moved behind the same stand-in Toddle and the same checks.
Old and new code live side by side in between: a feature not yet moved runs
as it does today, behind the new registry's switches.

1. **Foundation** (done): TypeScript, React and Tailwind on Vite+, in `app/`:
   the N1 token bridge (`src/tokens/toddle.css`), Mzizi's primitives and
   harness (the harness since removed, never used), `SectionErrorBoundary`, the local log
   (`src/lib/observability.ts`), the feature registry (`src/features/`), and
   the shadow-root mount (`src/runtime/mount.tsx`), with tests. Nothing of
   `app/` ships yet: the packaged extension is unchanged until step 2.
2. **Extension pages**: the menu, licence and welcome pages. No Toddle page
   is touched, so the lowest risk.
   - **The toolbar menu** (done): `src/pages/menu.html`, React on Mzizi's
     Switch, Button, Input, Textarea, Label and NativeSelect, on Mzizi's
     tokens with the Nyuchi brand (`src/tokens/mzizi-globals.css`), light
     and dark following the system. 400px wide, on Mzizi's spacing; past
     Chrome's 600px it scrolls inside itself, its footer kept in view. Built by Vite+ into `build/`,
     which `scripts/build.mjs` builds and packages and `e2e/run.mjs` loads.
     The licence check and the switch definitions stay one copy each
     (`src/lib/licence.ts`, `src/lib/settings.ts`, since the trim; first as
     `src/licence.js` and `src/settings.js`), installed before the page's
     module.
     Mzizi's Switch needed one local change: its classes key on Base UI's
     `data-checked`, and Radix sets `data-state` (to report to Mzizi).
   - **The licence and welcome pages** (done): `src/pages/options.html`
     and `welcome.html`, sharing one licence form, one status block and the
     menu's switch rows and storage hook (`src/pages/shared/`). Both refuse
     to run in a frame (`src/pages/shared/frame-guard.ts`). With them, every
     page of the extension's own is on the foundation, and `src/` held only
     what runs on Toddle, the background worker, and the two scripts the
     pages shared with it (since moved to `src/lib/`).
3. **The pilot inside Toddle: the flags switch** (done). The machinery every
   in-page feature needs, proven on the smallest one first: one isolated-world
   script for all rebuilt features (`src/content/toddle.tsx`, built by
   `vite.content.config.ts` into `build/content/toddle.js`, React once); each
   feature in a closed shadow root (`src/runtime/mount.tsx`), its styles
   adopted as text and made shadow-safe (`src/runtime/shadow-css.ts`: Chrome ignores
   Tailwind's `@property` declarations inside a shadow root); Toddle's live
   tokens through the bridge; and the end-to-end suite's own build opening
   the shadow roots so its checks can look inside. The switch had no checks
   before; it has six now, on a stand-in of Toddle's header.
4. **Student sidebar and teacher group** (done): the largest feature, on
   the machinery the pilot proved. The panel and everything in it is React
   in the isolated world (`src/features/student-sidebar`), on Mzizi's Button
   and Badge and Toddle's tokens (`tokens/toddle.css` gained Toddle's
   spacing, type and icon-button tokens), in a closed shadow root, with no
   portal. The registry decides whether it runs. What only Toddle's page
   holds is read by a page half with no UI (`src/page-world/student-sidebar.js`), which
   talks to the sidebar on a private `MessageChannel` handed over at
   `document_start` (`src/content/channels.ts`, in `build/content/start.js`), and is checked again on
   arrival. Its data comes from the same roster and queries, loaded in the
   isolated world too. The free flags eye in Toddle's own popover moved
   into the flags feature (and was later removed: while flags are
   concealed, only the sidebar's Show flags shows a student's). With it,
   the sidebar's polish:
   - **Clear buttons** (done, in 0.8.4, carried over as they are): "Message
     the family" in words beside Contacts; "Not marked" beside Toddle's
     empty circle; the top bar names the view.
   - **Spacing and layout.** Lighter dividers between sections, the label
     column aligned, all on Toddle's spacing tokens. The rules carried over
     onto the tokens unchanged; the lighter dividers are still to do.
   - **Toddle's icons** (done): read by the page half, checked again in
     `toddle/shape.ts`, drawn by a component (`toddle/icons.tsx`).
5. **Gradebook** (done): toolbar, table view, expand toggles, tooltip and
   CSV in `src/features/gradebook/`, each in its own closed shadow root
   (the toggles one per header cell; `runtime/mount.tsx` now shares one
   parsed stylesheet between roots), on Mzizi's Button, NativeSelect,
   Badge and Table (added, with one marked local change: a class for its
   scrolling container). `src/gradebook-core.js` is `core.ts`, typed, its
   tests in vitest; reading `getAssignmentBasicDetails` and everything drawn from the
   state are pure and tested (`parse.ts`, `model.ts`). What touches
   Toddle's own grid DOM (header cells, spans, widths, hiding the grid, the
   toggles' cells) is `src/toddle/gradebook/dom.ts`, unchanged in
   behaviour; the messages to the page world are `bridge.ts`, each
   shape-checked, on a private channel of the gradebook's own, handed to
   the page world before Toddle's scripts run (`src/content/channels.ts`,
   in `build/content/start.js`, as the sidebar's). The canvas patch itself
   stays in the page world, as `src/page-world/gradebook-grid.js` since the split of
   `hook.js` (the trim, below), taking the query channel through a private
   handle. Licence gating as
   before (`gate.ts`: fails closed; every load checks it), and now also
   when a licence lapses: what it opened closes. The licence page opens
   only on a person's own action. Submission-status colours are tokens
   (`src/tokens/gradebook.ts`); grade-scale colours stay Toddle's data.
6. **Home page**: My classes, teacher names (done). Both are drawn in the
   isolated world, each in closed shadow roots: the My classes option in
   Toddle's course filter (a native radio in Mzizi's Label, since it joins
   Toddle's own radio group), the tag by the heading (Mzizi's Badge), and
   a primary teacher's name beside each class, on the home page and a
   student's profile (`src/features/my-classes/`,
   `src/features/teacher-names/`, started together by
   `src/features/home/`). `shouldRun()` decides both, from the extension's
   own storage and licence: teacher names stay off until the licence (`src/lib/licence.ts`) says
   yes. Toddle's markup is read in `src/toddle/home/selectors.ts`. The page
   world keeps only what reads Toddle: `src/page-world/courses-page.js` extends
   Toddle's `getCoursesFeed` with a fixed text and asks Toddle's Apollo
   client to load it again; since the trim, reading the list, narrowing it
   for My classes and the kept first page are the isolated world's
   (`src/toddle/home/feed.ts`, from `document_start`), and a profile's
   classes are asked of the roster there; the two talk on a private port,
   handed to it by `src/content/channels.ts`, in `build/content/start.js` at `document_start`, before
   Toddle's own scripts run (`src/toddle/home/page-half.ts`).
7. **Attendance dashboard** (done): the year group and "Now: class ·
   teacher" under each name, and the current block's border, in
   `src/features/attendance-now/`, each line in its own closed shadow root,
   on Mzizi's Button and Toddle's tokens (the border's teal is a token too,
   `src/tokens/toddle-page.css`), on the Students tab and the Excusals tab.
   Its Toddle adapters are `src/toddle/attendance/`: the dashboard's markup
   and block times, the primary teachers through the query channel (the
   allow-list's own `getCourseDetailsBatch` text), and the page-world half's
   answers, shape-checked. `src/page-world/attendance-page.js` stays in the page world
   capturing only (since the trim): it extends the Students tab's request
   as before, copies the dashboard's answers without changing them, reads
   React's props for each row's student and the page's clock, and hands
   them to the isolated world on a private `MessageChannel` handed over at
   `document_start` (`src/content/channels.ts`, in `build/content/start.js`),
   only while told it may. What they mean, the rows and the sidebar's
   "Now" are worked out in `src/toddle/attendance/` (`capture.ts`,
   `page-channel.ts`), and the Now line's host carries its class and block
   (`.tee-dash-now[data-tee-class]`). Outside a class the second line says
   where the student's day is ("Next: …", "After school · …", "No school
   today"), worked out in `src/features/attendance-now/lines.ts`.
   The Excusals tab, captured from the real page on 6 October 2026, is its
   own feature, `src/features/attendance-excusals/` (the name line, the
   type line under the date, the Time out column, on every list), with its
   Toddle adapters in `src/toddle/attendance/` (`excusals-dom.ts` for the
   markup, `excusals-data.ts` and `school-days.ts` for the data,
   `excusals-match.ts` for which excusal a row is, `time.ts`). The page
   world only captures: `src/page-world/attendance-page.js` copies the fields it uses
   out of `getOrganizationAttendanceExcusal`,
   `getCurriculumProgramPeriodSet` and `getRoutineRotationDays` and hands
   them over on the same private channel; nothing is drawn or worked out
   there. `rowOf` and `planOf` (the class in the block now, the day's
   blocks with the student's class in each) moved to `app/` in the trim.
8. **Flags' page-world half** (done): `src/page-world/flags-page.js` is now only
   what has to run in Toddle's page, the canvas transform: while flags are
   concealed, glide-data-grid is handed a copy of each student cell with
   its flag icons emptied, through the grid's private handle
   (`gradebook-grid.js`), and a
   revealed student's row is left as Toddle drew it. Everything else moved
   to the isolated world. The `<html>` class and the page's copy of the
   choice are read at `document_start` by `build/content/start.js`
   (`src/content/start.ts`, a new isolated-world bundle, no React), which
   also hands the canvas half its private `MessageChannel`
   (`src/toddle/flags/page-channel.ts`) before Toddle's own scripts run.
   The flags feature says the state, the reveal and when to repaint on it,
   and owns the retry schedule. The flags nonce (`data-tee-fn`) and the
   window message are gone: nothing about flags, the reveal's student id
   included, goes on the window any more. It fails closed throughout: the
   canvas half starts concealed, and anything but exactly `hidden: false`
   conceals.
9. **`app/` moves into `src/`** (done, last, once the trim below was done):
   `src/features/`, `src/toddle/`, `src/pages/`, `src/page-world/` (the
   MAIN-world page halves, kept visibly apart for the security review),
   `src/background/`, and homes for tokens, lib, runtime and components,
   with `git mv` so history follows. Build config, manifest, tests,
   end-to-end run, lint and every document follow, in one pull request,
   done when no other work has pull requests open on `app/`.

### Trimming the page halves

The rule for the page world (`src/page-world/` since step 9; `src/`
until then): only the page-world halves that cannot run in the isolated world, with no
rendering, no formatting and no business logic. One unavoidable exception
is the gradebook's canvas cell renderer, which Toddle's grid calls
synchronously in the page world. Each move is its own pull request; the
audit, file by file, is in [#42][i42].

| File                                                             | Lines (before → now) | What is left, and why it is in the page world                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flags-page.js`                                                  | 214 → 169            | The canvas transform: grid cells are page objects, asked for in sync                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `page-settings.js` → `viewer-page.js`                            | 169 → 118            | Reading who is signed in from Toddle's store, when asked on a private channel. `TEE_FEATURES`, the `tee-settings` copy, the settings message and its nonce are gone: every page half is told on its own channel                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `hook.js`                                                        | 1513 → 364           | The query channel and the write block alone: Toddle's sign-in, the fetch and the gate are only in the page world. The grid patch is its own file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `gradebook-grid.js` (new)                                        | 0 → 1193             | The canvas grid patch: index translation, the badge renderer (the one drawing in the page world: the grid calls it there), header labels and measurements. Moved out: reading the assessments (`bridge.ts`), the students by email, the status colours (`CANVAS_STATUS`) and whether the canvas took the columns (`verify.ts`)                                                                                                                                                                                                                                                                                                                                                                                |
| `licence.js`, `settings.js`                                      | 455, 73 → 0          | None: isolated world and the extension's pages. Now `src/lib/licence.ts` and `src/lib/settings.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `settings-bridge.js`, `sidebar-bridge.js`, `gradebook-bridge.js` | 110, 51, 40 → 0      | None: isolated world. Now `src/content/channels.ts`, `viewer.ts` and `stored-flags.ts`, in `build/content/start.js`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `flags.css`                                                      | 67 → 0               | None: isolated-world CSS. Now `src/content/flags.css` (dead header-switch rules dropped), built into `build/content/flags.css`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `courses-page.js`                                                | 635 → 353            | Toddle's course list request: the fixed fields added on the way out, the answer handed to the isolated world and back (only this world sees Toddle's `fetch`); Toddle's Apollo client, to load the list again (under React's root). Reading the list, My classes, the kept first page: `src/toddle/home/feed.ts`                                                                                                                                                                                                                                                                                                                                                                                              |
| `roster.js`                                                      | 811 → 0              | None: the page world no longer asks it. Now `src/toddle/roster.js`, built into `build/content/toddle.js` (isolated world only)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `background.js`                                                  | 221 → 0              | None: the service worker is `src/background/` (TypeScript), built into `build/background.js`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `student-sidebar.js`                                             | 1547 → 1555          | Reading only: React props (who a click is about, whose a flag is, Toddle's popover), the click and hover takeover (decided in the event, from state the extension pushed: on, for which address, profile address or not), Toddle's store and Apollo cache, its icon module, its chat actions, the year in its requests. What a setting means, the field labels, the admin-portal and profile-address rules, a "Now:" line's class and block, which icons, and the kept year moved to `app/`; a Periods-tab row's block too, and the dashboard's "Now" comes from the attendance channel in `app/` (the attendance trim, which also moved the dashboard row reading, `rowBox`, here from `attendance-page.js`) |
| `attendance-page.js`                                             | 1381 → 945           | The request extension (two literal names added, taken out of the answer), plain copies of Toddle's dashboard answers, React's props for each avatar's student, the page's clock: only the page world can reach them. No block, day, class, mark or line is worked out there, and nothing is on `window`                                                                                                                                                                                                                                                                                                                                                                                                       |
| `queries.js`                                                     | 462 → 464            | The allow-list and its gate, word for word: they have to sit beside the fetch they guard, in the page world (the isolated world loads the same file)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

In all, the page world went from 7,266 lines in fifteen files (as audited
in [#42][i42]) to 5,161 in eight, every one of them reading Toddle's page
and deciding nothing; since step 9 they are `src/page-world/`.

A feature is done when its module declares itself, its UI is Mzizi
components on Toddle tokens, it sits inside an error boundary, its Toddle
access is behind the adapters, and every end-to-end check that covered it
still passes.

## Next steps

1. **One decision for every feature** (done with the trim: every feature
   asks `shouldRun()`, and nothing in the page world decides). Still to
   do: the menu's switch rows from the registry rather than a second
   list.
2. **"Copy diagnostics"** in the toolbar menu, from the local log.
3. **0.9.0**: only when the rebuild is 100% complete ([#42][i42]), and
   when the owner decides, `staging` is released to `main` as the next
   minor ([RELEASING.md](../RELEASING.md)).
