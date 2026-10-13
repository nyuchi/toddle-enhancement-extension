# Development

How to build, test and load the extension, what CI checks, and how to add
a feature. For how the parts fit together, read
[architecture.md](architecture.md) first.

## Set-up

Node 20 or later (CI uses Node 22) and npm.

```sh
npm ci                              # Vite+, React, the test tools
npx playwright install chromium     # once, for the end-to-end run
```

`npm ci` is needed before anything else: `npm test`, the build and the
end-to-end run all build `src/` with Vite+ first, and stop with
"Vite+ is not installed" without it.

## Commands

| Command                | What it does                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npm test`             | Builds `src/`, checks the manifest, syntax-checks `src/page-world/`, runs the node tests, then the vitest tests |
| `npx vp check`         | Format, lint and type check, the org's Vite+ check (`npm run check` is the same)                                |
| `npm run lint`         | `vp lint --deny-warnings`: type-aware lint, and any warning fails                                               |
| `npm run fmt`          | Formats the repository, Markdown and JSON included                                                              |
| `npm run e2e`          | The built extension in Chromium, driven on a stand-in Toddle                                                    |
| `npm run build`        | Builds `src/`, then packages `dist/toddle-enhancement-extension-<version>.zip`                                  |
| `npm run test:licence` | `src/lib/licence.ts` in a real Chromium, against six licence cases                                              |
| `npm run shots`        | Store screenshots from the built zip (`store/src/capture.mjs`); `shots:check` validates them                    |

Before pushing, run `npx vp check`, `npm run lint` and `npm test`. All three
must pass with no warnings.

## The pre-commit hook

`npm ci` (its `prepare` script, `scripts/install-hooks.mjs`) points this
clone's `core.hooksPath` at `.githooks/`, so `git commit` runs
`.githooks/pre-commit`, which runs `scripts/pre-commit.mjs`:

1. `vp lint --deny-warnings` when a script (`.js`, `.mjs`, `.ts`, `.tsx`
   and the like), `tsconfig.json` or a package file is staged: the whole repository, as CI lints it, in about
   a second (named files alone get different type information from CI's,
   so the two could disagree), any warning a failure;
2. when anything they read is staged (`src/`, the manifest, what builds
   `src/`, or the tests themselves), `src/` built as `npm test` builds it,
   then the static security tests that read it: `test/security.test.mjs`,
   `test/closed-loop.test.mjs` and `test/bundle.test.mjs`;
3. Semgrep on the staged files, with the `p/default` rules and metrics
   off, when `semgrep` is on your `PATH`: a finding on a line that is new
   against `HEAD` (and, concluding a merge, against the branch coming in)
   fails it; one on a line it leaves alone is noted and left to CI. Without it,
   or when it cannot run (offline: it fetches the rules from the Semgrep
   registry each time, which adds several seconds), the hook says so in
   one line and goes on: install it with `brew install semgrep` or
   `pipx install semgrep`.

It takes a few seconds; the full `npm test` and the end-to-end run stay in
CI. It checks files as they are on disk, so a file staged in part is
checked whole (the hook names it), and so is work you have not staged; CI
checks the commit itself. `npm ci` turns the hook on only where that
silences nothing: if `core.hooksPath` is already set (in this clone or
globally) or `.git/hooks/` has hooks of your own, it leaves them and says
so; run `git config core.hooksPath .githooks` to use these instead. A Git
client that cannot find `node` (a GUI app started without your shell's
`PATH`) skips the checks with a note.

The hook does not check formatting: the organisation's format job pins
its own formatter, and the Vite+ in this repository's lockfile disagrees
with it on a few files today, so a local check would refuse commits CI
accepts. Run `npm run fmt` on what you changed.

**Trust.** The hook is a tracked file, so a commit runs the version on the
branch you have checked out, the same way `npm ci` and `npm test` run that
branch's code. Review a contributor's branch before committing on it, as you
would before running its tests. To commit without the hook on a branch you
haven't reviewed, set `git config --unset core.hooksPath` in that clone.

A moved file is compared with its old path, so moving a file doesn't turn
its existing Semgrep findings into new ones; those stay CI's to report.

## Keeping the clone light

`npm run clean` (`scripts/clean.mjs`) removes what the build and the tests
generate (`build/`, `dist/`, `e2e/artifacts/`, Vite's caches), Claude Code
worktrees with nothing uncommitted, and local branches that are done:
everything on them is already in `origin/main` or `origin/staging` (a squash
merge included), or their remote branch was deleted after the pull request
merged while they held nothing unpushed. It touches only what Git ignores,
never `main`, `staging`, the branch checked out or one in a worktree, and
names anything it leaves. `--dry-run` lists, `--deep` also removes
`node_modules` and npm's cache, `--no-fetch` works offline.

It runs on its own:

- after a `git pull` that merges (`.githooks/post-merge`, on with the
  pre-commit hook);
- after Claude Code merges a pull request (`.claude/settings.json`, a
  `PostToolUse` hook), in whichever of the three clones (this one,
  `learning`, `nyuchi-licence-server`) the pull request belongs to, when it
  sits next to this one.

GitHub deletes a pull request's branch when it merges, in all three
repositories, so a merged branch's local copy is recognised as done.

## Editor

`.vscode/extensions.json` recommends, for VS Code and editors that read it:

- **Oxc** (`oxc.oxc-vscode`): Oxlint and Oxfmt, the linter and formatter
  `vp check` and `npm run lint` run, so problems show as you type;
- **Semgrep** (`semgrep.semgrep`): the scan the pre-commit hook runs;
- **SonarQube for IDE** (`sonarsource.sonarlint-vscode`);
- **EditorConfig** and **markdownlint**, for `.editorconfig` and
  `.markdownlint.jsonc`.

Nothing in `.vscode/` or `.githooks/` is packaged: `scripts/build.mjs`
zips only what its `INCLUDE` lists.

## The build

`scripts/lib/pages.mjs` runs Vite+ four times:

1. `vite.config.ts`: the three extension pages, from `src/pages/*.html`,
   into `build/src/pages/` with their assets. Relative paths, no inline
   script, no module-preload polyfill, as MV3's content security policy
   requires.
2. `vite.content.config.ts`: `src/content/toddle.tsx` into
   `build/content/toddle.js`, one self-contained IIFE (a content script is a
   classic script) with React once and the styles as text for each shadow
   root.
3. `vite.content.config.ts --mode start`: `src/content/start.ts` into
   `build/content/start.js`, the isolated world's `document_start` script:
   no React, no styles, a few hundred bytes.
4. `vite.worker.config.ts`: `src/background/worker.ts` into
   `build/background.js`, the service worker: one classic script, not
   minified, so what ships reads as written (the end-to-end run points a
   test copy at its stand-in revocation list).

The build runs third-party code, so it gets an **allow-list of environment
variables** (`buildEnv()`: `PATH`, `HOME`, temp and locale variables, `CI`
and the Windows equivalents), never the release job's secrets. A secret
added later is kept out without anyone remembering to
(`test/build-env.test.mjs`).

`scripts/build.mjs` then zips `manifest.json`, `src/page-world/`, `icons/`
and `build/` with the deterministic writer in `scripts/lib/zip.mjs`, and writes
`dist/build.json`. Options:

- `--version x.y.z` stamps a version into the packaged manifest only (a
  staging patch is versioned by its tag).
- With `CRX_PRIVATE_KEY` set, it also signs a `.crx` and writes
  `update.xml` (the self-hosted channel, not offered).
- If `src/lib/licence.ts` still has the placeholder public key, it prints
  **DO NOT UPLOAD** and records `"licenceKey": "placeholder"`.

`build/` and `dist/` are not in git.

## Tests

### Node tests (`test/`)

Run by `npm test` with node's own test runner. They read `src/` and
the built `build/`.

| File                       | Holds                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `closed-loop.test.mjs`     | Permissions, outside addresses, `fetch` calls, message listeners, the query allow-list, the feedback fields  |
| `security.test.mjs`        | One or more regression tests per security finding; closed shadow roots; no portals                           |
| `bundle.test.mjs`          | What ships, in `build/`: no `eval`, one `fetch`, known addresses only, closed shadow roots, no inline script |
| `build-env.test.mjs`       | The page build gets no secret from the environment                                                           |
| `data-fields.test.mjs`     | `docs/data-schema.md`, the query allow-list and `QueryName` name the same queries                            |
| `schema.test.mjs`          | Every query against the schema rules Toddle has enforced                                                     |
| `background.test.mjs`      | The background worker: the revocation list, the update from 0.8.2                                            |
| `roster.test.mjs`          | A student's classes and a class's teachers (`src/toddle/roster.js`)                                          |
| `courses-page.test.mjs`    | The home page's page half: the fixed fields, its port, the fallbacks; no decisions left in it                |
| `attendance-page.test.mjs` | The Attendance dashboard details                                                                             |
| `student-sidebar.test.mjs` | The sidebar's rules                                                                                          |
| `hook.test.mjs`            | Which student a gradebook row is (`gradebook-grid.js`)                                                       |
| `publish-cws.test.mjs`     | Chrome Web Store upload and publish, against a stub store                                                    |
| `changelog.test.mjs`       | Release notes from `## Unreleased`                                                                           |

`scripts/validate.mjs` (run by `npm test` after the build) checks the manifest for
what makes Chrome reject an upload.

### Unit tests in `src/` (vitest)

`vp test run`, the last step of `npm test`. Files are
`src/**/*.test.{ts,tsx}`, in jsdom unless a file asks for node. They cover
the registry and `shouldRun()`, the shadow-root mount and its CSS, the
tokens, Mzizi's Button and Switch with their local changes, the flags
feature's header placement and hiding rules, the menu model, the feedback
form, the licence status, local-only logging, the licence check and the
switches (`src/lib/licence.test.ts`, `settings.test.ts`), and the isolated
world at `document_start` (`src/content/start.test.ts`: the page halves'
channels and the settings bridge), and the home page's course list
(`src/toddle/home/feed.test.ts`: who teaches what, My classes, the walk;
`service.test.ts`: the real page half and the service on one channel;
`page-half.test.ts`: what the home page features read).

### End to end (`e2e/`)

`npm run e2e` builds `src/`, copies the extension to a temporary folder and
loads it into Chromium with Playwright, on stand-in Toddle pages
(`e2e/toddle.mjs`) served at Toddle's real addresses with made-up
students. In its copy it:

- swaps in a throwaway licence public key and activates a key signed with
  its pair through the real licence page; the production key never comes
  near a test;
- opens the closed shadow roots (one value in `build/content/toddle.js`),
  so its checks can look inside;
- freezes the clock on a school day.

Every network request is recorded; the run fails if any goes anywhere but
Toddle, except the feedback post from the menu. Page-script attacks
(forged queries, overheard answers, forged settings and flag messages) are
tried and must fail. Screenshots go to `e2e/artifacts/`.

`e2e/run.mjs` is the runner: it builds the test copy, launches one
browser and runs every section in order, each taking up where the one
before left off. The checks are one file per feature (`pages`, `licences`,
`flags`, `home`, `sidebar`, `attendance`, `gradebook` and `network`, each
`e2e/<feature>.mjs`), and `e2e/harness.mjs` holds what they share: the
clock, `check()`, the test build, the browser with its network record, and
the helpers. A new check goes in its feature's file; a new section is a
function exported there and added to `steps` in `e2e/run.mjs`.

`E2E_HEADED=1 npm run e2e` shows the browser.
`CHROMIUM_PATH=/path/to/chromium npm run e2e` uses one already installed.

The stand-in copies exactly the Toddle markup, props and answers the
extension relies on. When Toddle changes one, change the stand-in first,
see the run fail, then fix the extension.

## CI

`.github/workflows/ci.yml`, on every pull request and on every push to a
branch other than `main`:

- **check**: `npm ci`, `npm audit --audit-level=high --omit=dev` (a known
  high or critical vulnerability in a package that ships fails the build),
  `npm test`, `npm run lint` (warnings fail), the
  version guard (`scripts/check-version.mjs`: into `staging`, no version
  bump and a note under `## Unreleased`; into `main`, a bump and a
  changelog section when shipped files change), the org's next-version
  check, `npm run build`, and the zip uploaded as `extension-pr-<number>`;
- **dependency-review** (pull requests only): the organisation's reusable
  dependency review (`nyuchi/.github`), failing on a new or changed
  dependency, runtime or development, with a known high or critical
  vulnerability;
- **e2e**: `npm run e2e`, with its screenshots kept.

CodeQL's default setup scans the code (`javascript-typescript`) and the
workflows (`actions`) on pull requests and pushes; Dependabot opens
security updates. Both are repository settings, enforced from the
enterprise (nyuchi/.github#94), not files here.

The organisation's required Vite+ checks run `vp check` on pull requests,
with the format settings in `vite.config.ts` (`fmt`, kept identical to the
org's `.oxfmtrc.json`). The release workflows run `npm test` and the
end-to-end run again before anything is published. See
[RELEASING.md](../RELEASING.md).

## Loading it unpacked

From a build:

1. `npm run build`, or download a zip from a GitHub release or a pull
   request's CI run (`extension-pr-<number>`).
2. Unzip it.
3. `chrome://extensions` → **Developer mode** on → **Load unpacked** →
   choose the unzipped folder.

From the repository: once `npm test` or `npm run build` has written
`build/`, load the repository folder itself. After a change in `src/` outside `src/page-world/`,
build again and press reload on the extension's card.

Remove the store copy first: two copies fight each other. An unpacked copy
does not update itself.

## Adding a feature and its switch

A feature with its own switch in the toolbar menu touches these places:

1. **The switch.** Add the key and its default to `DEFAULTS` in
   `src/lib/settings.ts`, and to `Settings` in `src/lib/extension.ts`.
2. **The registry.** Declare the feature in `src/features/registry.ts` with
   `defineFeature()`: a kebab-case id, title, `tier` (`free` or
   `licensed`), `switch` (the key from step 1), `pages`, and `needs` (its
   queries).
3. **The licence.** For a licensed feature, add the key to `FREE` (false)
   and `LICENSED` (true) in `src/lib/licence.ts`, so the bridge tells the page
   it is allowed.
4. **The menu and welcome page.** Add a row to the right group in `GROUPS`
   (`src/pages/menu/Menu.tsx`), add the key to `LICENSED_SWITCHES` or
   `FREE_SWITCHES` and to `MenuView` in `src/pages/menu/model.ts`, and add
   the same row to `src/pages/welcome/WelcomePage.tsx`.
5. **The gate.** Rebuilt features: start it from `src/content/toddle.tsx`,
   decide with `shouldRun()`, and mount with `mountFeature()` (closed
   shadow root, error boundary). A page-world half in `src/` decides
   nothing: tell it what it needs on its private channel.
6. **New Toddle data.** Add the query, word for word, to the allow-list in
   `src/page-world/queries.js`; its name to `QueryName` in `src/features/define.ts`;
   its section to [data-schema.md](data-schema.md); and its
   answer to the stand-in in `e2e/toddle.mjs`. Read-only: a mutation is
   refused.
7. **Checks.** End-to-end checks in the feature's file in `e2e/`, and a note under
   `## Unreleased` in `CHANGELOG.md`.

Tests that hold these together:

- `src/features/registry.test.ts`: ids are unique; every switch a feature
  names is in `src/lib/settings.ts`; every switch but `enabled` belongs to a
  feature; every query a feature needs is on the allow-list.
- `test/data-fields.test.mjs`: the allow-list, `QueryName` and the data
  fields document name the same queries.
- `src/features/define.test.ts`: the order of `shouldRun()`.
- `src/pages/menu/model.test.ts`: locked, dimmed and live switches.
- `src/lib/settings.test.ts`, `src/features/define.test.ts`: the master
  switch and licence gating, in the one place they are decided.
- `test/closed-loop.test.mjs`, `test/schema.test.mjs`: new queries, URLs
  and listeners.

Two rules hold for every feature. Descriptors, rubric levels, scales and
grade colours are never set in code: they always come from Toddle. And no
Toddle data leaves the browser.
