# Changelog

All notable changes to the Toddle Enhancement Extension.

The version in `manifest.json` is the release version: merging a bumped
manifest to `main` cuts the release. See [RELEASING.md](RELEASING.md).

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
