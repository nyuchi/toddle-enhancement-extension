# Toddle Enhancement Extension

A Chrome extension for the [Toddle](https://www.toddleapp.com) gradebook. It adds
the views Toddle does not have, and one thing Toddle has no answer for at all:

- **Per-criterion columns** — every assessment tool expanded into one column
  per standard, criterion or checklist item, with the whole class visible at
  once, instead of one icon per student and a side panel you open thirty times.
- **A flag switch** — hide Toddle's student flags everywhere with one switch, so
  a gradebook can go on a projector or into a screen share without putting a
  flag in front of the room.
- **CSV export** — student × assessment × criterion × result × submission status.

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

## The flag switch

Toddle marks students with flags. They are useful — that is the point of them —
and they are exactly what you do not want on a projector, in a screen share
with a parent, in a lesson observation, or in a screenshot pasted into a
planning document.

The extension adds a switch to the Toddle header. One click hides student flags
across Toddle: the gradebook grid, the Standards and Learning goals tabs,
Attendance and the attendance dashboard, the class portfolio, All submissions,
the grading view, global search results, and the student profile header. The
setting persists across navigation and browser sessions, so it is armed before a
lesson rather than remembered during one.

**It hides flags, not names.** Students stay identifiable to you — you are still
teaching, and a gradebook of anonymous rows is no use to anyone. It is the flag
that comes off the screen, because that is the piece of information the room
should not be reading.

The gradebook body is a `<canvas>`, so a flag drawn there cannot be hidden with
CSS. `src/flags-page.js` empties the flag out of the cell before
glide-data-grid paints it; `src/flags.js` hides the ones Toddle renders as
ordinary DOM everywhere else.

It is a lid, not a lock: it changes what Toddle draws, so it depends on Toddle's
own markup, and it does not stop anyone deliberately opening a student's
profile. Arm it before you share and check the switch is on.

## Controls

- **Expand all / Collapse all** — expands every assessment with at least one
  expandable tool, respecting the focus dropdown and the type chips.
- **Per-assessment chevron** — every "Standard based rubric" header cell carries
  a ›/‹ button that expands every expandable tool of that assessment at once.
- **Focus dropdown** — narrow to a single assessment.
- **Type chips** — filter to Summative / Formative / Learning experience /
  Worksheet. Filters which assessments get standards columns; it does not hide
  Toddle's own columns.
- **View: in grid / table** — in-grid is the default; table is the fallback, and
  can also be chosen deliberately.
- **Export CSV** — student × assessment × criterion × result × submission status.

### What each tool expands into

| Tool                   | Columns               | Cell shows                                                |
| ---------------------- | --------------------- | --------------------------------------------------------- |
| Standards-based rubric | one per standard      | the descriptor's abbreviation                             |
| Score-based rubric     | one per criterion     | the descriptor's score, label on hover                    |
| Rubric                 | one per criterion row | the level label, shortened to initials if long            |
| Single-point rubric    | one per standard      | chosen column, or the teacher's text                      |
| Checklist              | one per item          | ✓ / ✗ for yes-or-no options, else the option label        |
| Score                  | one                   | the score, e.g. `7/10`                                    |
| Comment                | one                   | the comment, truncated; full text on hover and in the CSV |
| Grade scale            | one                   | the grade's abbreviation or label                         |
| Learning goals         | one per goal          | the rating's abbreviation                                 |

Every one of those labels comes back from Toddle per assessment. **No scale,
descriptor set or abbreviation is defined in this extension** — a school using
"Exceeding / Meeting / Approaching" and a school using a 1–7 scale each see
their own wording, because both are simply read from Toddle. Tools the
extension cannot read are skipped and named in the toolbar note.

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
- blocks write operations outright, so the extension cannot change a gradebook
  even by accident.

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
   wrapper revisited. On any error the extension falls back to table view.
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
src/hook.js                 page-world: fetch hook, read-only query proxy, grid patch
src/flags-page.js           page-world: empties flags out of canvas cells before paint
src/content.js              isolated world: gradebook toolbar, column expansion, CSV
src/styles.css              styling for the toolbar and injected columns
src/flags.js                isolated world: the header switch, DOM flag hiding
src/flags.css               styling for the switch and the hiding rules
scripts/build.mjs           package → zip, and → signed crx + update.xml when a key is set
scripts/validate.mjs        the manifest checks that keep Chrome from rejecting an upload
scripts/check-version.mjs   PR guard: packaged files changed ⇒ version must be bumped
scripts/publish-cws.mjs     Chrome Web Store upload + publish
scripts/lib/zip.mjs         deterministic ZIP writer
scripts/lib/crx.mjs         CRX3 signer and extension-ID derivation
docs/enterprise-deploy.md   managed rollout, and the flag switch's honest limits
docs/launch-checklist.md    what only a human can do before launch
store/                      Chrome Web Store listing copy and promo tiles
RELEASING.md                how a merge becomes a release
```

## Licence

MIT — see [LICENSE](LICENSE).
