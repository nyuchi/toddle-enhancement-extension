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
a step worth testing in the store is **tagged by hand as a patch** (staged
there, not published), and the minor (0.9.0) is released from `staging` to
`main` once the rebuild is ready for teachers.

## What the extension is

It makes Toddle work for the teacher in front of a class, without changing
Toddle. Every feature does one of four things:

| Theme                | Features                                                     |
| -------------------- | ------------------------------------------------------------ |
| **See more**         | Gradebook columns per criterion, grade-scale badges, CSV     |
| **Find faster**      | Student sidebar, My classes, teacher names                   |
| **Protect the room** | Hiding student flags while the screen is shown to a class    |
| **Reach people**     | The class's teachers to email; Toddle's chat with one person |

Read only, in the teacher's own browser, nothing sent anywhere. That promise
is what schools buy, and the rebuild keeps it unchanged.

## Decisions

1. **Toddle's tokens, Mzizi everything else.** Mzizi's N1 (tokens) is its
   declared swap seam. The extension fills N1 with Toddle's design tokens, so
   everything looks like Toddle, on Toddle's pages and on the extension's own.
   N2 to N8 are Mzizi as published.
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
live values. The extension's own pages (menu, licence, welcome) load a
snapshot of the same variables, kept in `tokens/toddle.css` and checked
against a captured Toddle page in CI.

The bridge maps the semantic names Mzizi and shadcn components use onto
Toddle's, once, in `tokens/bridge.css`. No component names a Toddle variable
or a colour directly.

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

| Node              | In the extension                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **N1 tokens**     | `tokens/`: Toddle's variables and the bridge above.                                                                                                                                                                        |
| **N2 primitives** | shadcn components from the Mzizi registry: Button, Switch, Checkbox, Tooltip, Badge, Sheet (the sidebar), Dialog, Tabs, Skeleton. Untouched, in `components/ui/`.                                                          |
| **N3 brand**      | One folder per feature, each component taking `{ log, motion, LiveRegion }` from the extension harness, each with a `data-slot`.                                                                                           |
| **N4 safety**     | `toddle/queries.ts`: the exact-match query allow-list (today's `queries.js`), and a Zod schema for every Toddle answer, checked before any component sees it. Text from Toddle is only ever rendered as text.              |
| **N5 resilience** | A `SectionErrorBoundary` around every feature mount. Timeouts and one retry around every Toddle request, and a circuit breaker per query. A feature that fails gives Toddle's own screen back; it never takes Toddle down. |
| **N6 pages**      | The toolbar menu, licence page and welcome page: composition of N2 and N3 only.                                                                                                                                            |
| **N7 shell**      | On Toddle: one shadow-root mount per feature, created by the feature runtime. On the extension's pages: one layout.                                                                                                        |
| **N8 assurance**  | The local log buffer, render and error events from the harness, "Copy diagnostics" in the menu.                                                                                                                            |

## A feature is a module

Every feature lives in `features/<id>/` and declares itself once:

```ts
export const feature = defineFeature({
  id: "student-sidebar",
  title: "Student sidebar",
  tier: "licensed",            // or "free"
  defaultOn: true,
  pages: [/\/platform\/\d+\//, /\/attendance-dashboard/],
  needs: ["teeStudentRoster", "teeStudentDay", "teeStudentHomeroom"],
  mount: SidebarMount,          // the React root for this feature
});
```

One feature registry reads these declarations and is the only place that
decides whether a feature runs: the master switch, the feature's own switch,
its licence tier, and the page. The menu's switches, the licence gating and
`docs/toddle-data-fields.md` are generated from the same declarations, so
they cannot drift from the code.

| Feature module      | Today                                                      |
| ------------------- | ---------------------------------------------------------- |
| `gradebook-columns` | `content.js`, `gradebook-core.js`, grid patch in `hook.js` |
| `gradebook-csv`     | `content.js`                                               |
| `student-sidebar`   | `student-sidebar.js`, `roster.js`                          |
| `teacher-group`     | inside `student-sidebar.js`                                |
| `my-classes`        | `courses-page.js`                                          |
| `teacher-names`     | `courses-page.js`, `attendance-page.js`                    |
| `attendance-now`    | `attendance-page.js`                                       |
| `flags`             | `flags.js`, `flags-page.js`, `flags.css`                   |

## Two worlds, and what goes where

The page Toddle runs in is not ours: any script on it can see and change
what runs there. So the rebuild moves all UI out of it.

- **Isolated world**: every React component, the feature runtime, the
  harness, settings and licence. Mounted in shadow roots, so neither
  Toddle's CSS nor ours can leak across.
- **Page world**: only what needs the page itself, kept small and with no
  UI: the fetch hook and query channel, reading React props for a student's
  id, and the gradebook grid patch (a canvas renderer, not React).

Today the student sidebar's whole UI runs in the page world. Moving it out
is a security improvement as well as a cleanup.

## Toddle adapters

Everything that depends on Toddle's internals lives in `toddle/`: the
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
through Mzizi's components, Zod at the edges. The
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
component and tested (`app/components/ui/button.test.tsx`). The extension's
own pages use Mzizi's sizes. Any other primitive that needs a Toddle size
gets the same treatment: a marked, tested local size, its values from N1.

## Order of work

Each step below is one pull request into `staging`, and can be tagged as a
patch for testing. The end-to-end suite (255 checks today) stays green at every step:
each feature is moved behind the same stand-in Toddle and the same checks.
Old and new code live side by side in between: a feature not yet moved runs
as it does today, behind the new registry's switches.

1. **Foundation** (done): TypeScript, React and Tailwind on Vite+, in `app/`:
   the N1 token bridge (`app/tokens/toddle.css`), Mzizi's primitives and
   harness, `SectionErrorBoundary`, the local log
   (`app/lib/observability.ts`), the feature registry (`app/features/`), and
   the shadow-root mount (`app/runtime/mount.tsx`), with tests. Nothing of
   `app/` ships yet: the packaged extension is unchanged until step 2.
2. **Extension pages**: the menu, licence and welcome pages. No Toddle page
   is touched, so the lowest risk.
   - **The toolbar menu** (done): `app/pages/menu.html`, React on Mzizi's
     Switch, Button, Input, Textarea, Label and NativeSelect, on a snapshot
     of Toddle's light and dark tokens (`tokens/toddle-snapshot.css`, taken
     from Toddle's design-system stylesheet). Built by Vite+ into `build/`,
     which `scripts/build.mjs` builds and packages and `e2e/run.mjs` loads.
     The licence check and the switch definitions stay one copy each
     (`src/licence.js`, `src/settings.js`), loaded before the page's module.
     Mzizi's Switch needed one local change: its classes key on Base UI's
     `data-checked`, and Radix sets `data-state` (to report to Mzizi).
   - **The licence and welcome pages** (done): `app/pages/options.html`
     and `welcome.html`, sharing one licence form, one status block and the
     menu's switch rows and storage hook (`pages/shared/`). Both refuse to
     run in a frame (`shared/frame-guard.ts`). With them, every page of the
     extension's own is on the foundation, and `src/` holds only what runs
     on Toddle, the background worker, and the two scripts the pages share
     with it (`licence.js`, `settings.js`).
3. **The pilot inside Toddle: the flags switch** (done). The machinery every
   in-page feature needs, proven on the smallest one first: one isolated-world
   script for all rebuilt features (`app/content/toddle.tsx`, built by
   `vite.content.config.ts` into `build/content/toddle.js`, React once); each
   feature in a closed shadow root (`runtime/mount.tsx`), its styles adopted
   as text and made shadow-safe (`runtime/shadow-css.ts`: Chrome ignores
   Tailwind's `@property` declarations inside a shadow root); Toddle's live
   tokens through the bridge; and the end-to-end suite's own build opening
   the shadow roots so its checks can look inside. The switch had no checks
   before; it has six now, on a stand-in of Toddle's header.
4. **Student sidebar and teacher group**: the largest feature, on the
   machinery the pilot proved. With it, the
   sidebar's polish:
   - **Clear buttons** (done, in 0.8.4, on the current sidebar): "Message
     the family" in words beside Contacts; "Not marked" beside Toddle's
     empty circle; the top bar names the view. The rebuild carries these
     over as they are.
   - **Spacing and layout.** Lighter dividers between sections, the label
     column aligned, all on Toddle's spacing tokens.
   - **Toddle's icons** carry over: the icon module is read in `toddle/`, and
     the safe shape renderer becomes a component.
5. **Gradebook**: toolbar, table view, CSV; the grid patch moves into
   `toddle/` unchanged.
6. **Home page**: My classes, teacher names.
7. **Attendance dashboard.**
8. **Flags, the rest**: the page-world canvas half (`src/flags-page.js`)
   stays where it is; it has no UI.

A feature is done when its module declares itself, its UI is Mzizi
components on Toddle tokens, it sits inside an error boundary, its Toddle
access is behind the adapters, and every end-to-end check that covered it
still passes.
