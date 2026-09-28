# Toddle Enhancement Extension

A Chrome extension for the [Toddle](https://www.toddleapp.com) gradebook. It adds
the views Toddle does not have, and one thing Toddle has no answer for at all:

- **Standards view** — one column per standard, every student visible at once,
  instead of one icon per student and a side panel you open thirty times.
- **Present mode** — hide every student identity with one toggle, so a gradebook
  can go on a classroom projector without showing the room who scored what.
- **CSV export** — student × assessment × standard × rating × submission status.

Toddle's own grid is untouched. Nothing is written back; nothing leaves the
browser.

Built by [Nyuchi Web Services](https://nyuchi.com). Product page:
[learning.nyuchi.com/toddle-enhancement-extension](https://learning.nyuchi.com/toddle-enhancement-extension).

---

## Install

**Teachers.** Download the `.zip` from the
[latest release](https://github.com/nyuchi/toddle-enhancement-extension/releases/latest),
unzip it, then in Chrome: `chrome://extensions` → **Developer mode** on → **Load
unpacked** → choose the unzipped folder. Open any gradebook: _Gradebook →
Assessments_.

**Schools.** Use a managed force-install so nobody needs Developer mode and
updates arrive on their own — see [docs/enterprise-deploy.md](docs/enterprise-deploy.md).

## Present mode

Click **Present mode** in the toolbar, or press `Alt+P`. Every student becomes
`Student 01`, `Student 02`, … across both views and the CSV export. A **Names
hidden** marker appears in the toolbar while it is on, and the setting survives
navigating around Toddle.

The gradebook body is an HTML `<canvas>`, so the student column cannot be hidden
with CSS. Instead the extension replaces that column's cells _before_
glide-data-grid paints them — the canvas is handed a cell the extension built
itself, rather than a copy of Toddle's with the name taken out, so there is no
field that might still be carrying an identity. Names, emails and photos never
reach the canvas.

Two deliberate details:

- **Row order is scrambled.** Sorting the roster by surname and numbering the
  rows would hand the room an alphabetical key. In Present mode the roster is
  ordered by a hash of the email instead — stable for a class, and readable
  backwards by nobody.
- **It fails loudly.** If the grid patch does not take, the toolbar says Present
  mode could not redact Toddle's grid and to switch to table view before
  projecting. A privacy control that quietly half-works is worse than one that
  is plainly off.

It hides the identity _column_. It does not hide a student profile or submission
that a teacher deliberately opens, and the blur applied to identity Toddle
renders outside the grid depends on Toddle's own class names. The limits are
written out in full in [docs/enterprise-deploy.md](docs/enterprise-deploy.md) —
worth reading before telling staff it is safe.

## Controls

- **Show standards** — expands every standards-based assessment at once.
- **Per-assessment chevron** — every "Standard based rubric" header cell carries
  a ›/‹ button that expands just that assessment.
- **Focus dropdown** — narrow to a single assessment.
- **Type chips** — filter to Summative / Formative / Learning experience /
  Worksheet. Filters which assessments get standards columns; it does not hide
  Toddle's own columns.
- **Present mode** — see above.
- **View: in grid / table** — in-grid is the default; table is the fallback, and
  can also be chosen deliberately.
- **Export CSV** — pseudonymised, and named `…-anonymised.csv`, while Present
  mode is on.

**Cell colour always means submission status** — late / not submitted / overdue /
pending, in the same colours as Toddle's own "Highlight cells" legend. The
descriptor is carried by the cell _text_ (NE / EM / DE / ME / MWD), never by the
background, so colour keeps one meaning across the whole gradebook.

## How it works

Toddle draws the gradebook body on a `<canvas>` (glide-data-grid) with
`headerHeight: 0` — the header you see is a real DOM `<table>`, the rows are
painted. The extension works with both halves.

**`src/hook.js`** runs in the page (MAIN world) at `document_start`. It:

- wraps `window.fetch` to remember the GraphQL endpoint and the auth headers the
  Toddle app is already sending, and to capture `getGradebookAssignments`
  responses, which give the assessment list in the order the gradebook shows;
- acts as a query proxy, so the auth token never leaves the page's world;
- patches glide-data-grid's `DataEditor`. That is a shared `forwardRef` object,
  so wrapping its `.render` persists across re-renders. The wrapper splices extra
  columns into `columns` and answers `getCellContent` for them. Rows are matched
  to students by reading the student column's `copyData`. Every index-based
  callback (`onCellClicked`, `onCellsEdited`, `onGridSelectionChange`,
  `getCellsForSelection`, `gridSelection`, `highlightRegions`, `onItemHovered`)
  is translated between injected and original column indices, so clicking a cell
  still opens the right student;
- replaces the student column's cells when Present mode is on.

**`src/content.js`** runs in the isolated world and owns all UI. It never sees the
auth token: it asks the hook, by `postMessage`, to run one query per assessment.
That query (`gbxAssessment`) returns the rubric's standards, the descriptor scale
and every student's ratings in a single request — so expanding an assessment
costs **one** API call, not one per student.

Matching `<th>` cells are inserted into Toddle's header table, the assessment's
`colSpan` widened, and the table width extended so the two halves scroll
together. If the grid patch fails for any reason the extension falls back to a
standalone table that uses Toddle's own metrics (44px rows, 220px frozen student
column, `#EBEBEB` borders).

## Known fragility

This rides on Toddle's internal, undocumented GraphQL API and on
glide-data-grid's internals. GraphQL introspection is disabled on Toddle's API,
so the query was reverse-engineered from the app's own requests rather than from
a published schema. Roughly in order of likelihood:

1. **`AssessmentGradebookDataGrid__container`** — the class the toolbar anchors
   to. If Toddle renames the component, the toolbar does not appear.
   _Fix: `GRID` in `src/content.js`._
2. **glide-data-grid internals** — the `forwardRef` shape and the
   `getCellContent` / `columns` prop names. A major version bump needs the
   wrapper revisited. On any error the extension falls back to table view — and
   Present mode reports that it could not redact the grid.
3. **Column id format** — `<assignmentId>__evaluationStatus__<toolId>_<TOOL_TYPE>`
   is how columns are matched to assessments.
4. **Query field names** — `standardRubricCriterias`,
   `standardRubricDescriptors`, `toolResponsesV2`, `assessmentType`. A schema
   change shows "Unavailable" in the affected column. _Fix: DevTools → Network →
   graphql while opening a rubric, and copy the current field names._
5. **`getGradebookAssignments`** operation name — if renamed, the assessment list
   never arrives and the toolbar stays inert.
6. **Toddle's identity class names** — used by the CSS blur layer in Present
   mode. This is the second line, not the mechanism; the canvas replacement does
   not depend on it.

Tested against Toddle WEB release v2.164.8.

Nothing about a particular school is baked in. Rubric levels, descriptors,
standards and their codes are whatever a school has configured in Toddle — the
extension reads them per assessment and renders what it finds, shortening long
level names to initials for the cell and keeping the full wording on hover.

## Development

```sh
npm test            # validate the manifest, parse both content scripts
npm run build       # → dist/toddle-enhancement-extension-<version>.zip
```

There are no dependencies — not for the extension, and not for the build. The
ZIP writer and the CRX3 signer are in `scripts/lib/`.

**Releasing is merging to `main`.** Bump `version` in `manifest.json`, add a
CHANGELOG section, open a PR; the merge tags, builds and publishes. Full details,
including how to wire up the Chrome Web Store and the self-hosted update host,
are in [RELEASING.md](RELEASING.md).

Because nothing in CI can tell you whether a change still works against Toddle,
every PR build is attached to the CI run as an artifact — load it unpacked
against a real gradebook before approving.

## Files

```
manifest.json               MV3 manifest, scoped to web.toddleapp.com
src/hook.js                 page-world: fetch hook, query proxy, grid patch, Present mode redaction
src/content.js              isolated world: all UI
src/styles.css              styling, including the Present mode layer
scripts/build.mjs           package → zip, and → signed crx + update.xml when a key is set
scripts/validate.mjs        the manifest checks that keep Chrome from rejecting an upload
scripts/check-version.mjs   PR guard: packaged files changed ⇒ version must be bumped
scripts/publish-cws.mjs     Chrome Web Store upload + publish
scripts/lib/zip.mjs         deterministic ZIP writer
scripts/lib/crx.mjs         CRX3 signer and extension-ID derivation
docs/enterprise-deploy.md   managed rollout, and Present mode's honest limits
RELEASING.md                how a merge becomes a release
```

## Licence

MIT — see [LICENSE](LICENSE).
