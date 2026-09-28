# Changelog

All notable changes to the Toddle Enhancement Extension.

The version in `manifest.json` is the release version: merging a bumped
manifest to `main` cuts the release. See [RELEASING.md](RELEASING.md).

## 0.6.0

Replaces the standards-only expander with the full build from the extension
work, and drops the Present mode that shipped in 0.5.0.

### Added

- **Every assessment tool expands**, not just standards-based rubrics:
  criterion rubrics, score-based rubrics, single-point rubrics, checklists,
  scores, comments, grade scales and learning goals. Each becomes one column
  per standard, criterion or item, and the per-assessment chevron expands all
  of an assessment's tools at once.
- **The flag switch.** One switch in the Toddle header hides student flags
  across Toddle — the gradebook canvas, the Standards and Learning goals tabs,
  Attendance and its dashboard, the class portfolio, All submissions, the
  grading view, global search and the student profile header. It persists
  across navigation and browser sessions.
- The GraphQL proxy blocks write operations outright, so the extension cannot
  change a gradebook even by accident.

### Removed

- **Present mode.** It pseudonymised students, which was the wrong answer: a
  gradebook of anonymous rows is no use to a teacher. What teachers actually
  need hidden is the _flag_, and the flag switch does that while leaving names
  alone.

### Changed

- Nothing about a particular school is baked in. Rubric levels, descriptors,
  standards and their codes are read from Toddle per assessment; no scale or
  abbreviation is defined in this extension. The comments that used one
  school's scheme as their example have been rewritten.

## 0.5.0

Renamed from **Toddle Gradebook — Standards Expander** to **Toddle Enhancement
Extension**. The standards view was only ever the first thing it did.

### Added

- **Present mode.** One toggle (or `Alt+P`) hides every student identity so a
  gradebook can go on a projector. The student column is replaced before
  glide-data-grid paints it, so no name, email or photo reaches the canvas; the
  extension's own table, tooltips and CSV export switch to the same pseudonyms.
  In Present mode the roster is ordered by a hash of the email rather than by
  surname, so the row order does not hand the room an alphabetical key.
- Present mode persists across navigation, and is re-asserted when Toddle
  remounts the grid on a route change.
- The toolbar states plainly when Present mode could **not** redact Toddle's own
  grid, rather than implying a privacy guarantee it did not deliver.
- Release automation: merging to `main` builds, tags, and publishes a GitHub
  release, and — when configured — pushes to the Chrome Web Store and to a
  self-hosted update host for managed installs.
- `npm run validate` checks the manifest against the rules that make Chrome
  reject an upload, and CI fails a pull request that changes packaged files
  without bumping the version.

### Changed

- Extension name, description and icons are now the Nyuchi product identity.

## 0.4.3

Last release under the old name. Standards view (in-grid and table), per-
assessment expansion, focus and type filters, submission-status colouring, and
CSV export.
