#!/usr/bin/env node
/**
 * The pre-commit hook (.githooks/pre-commit, turned on by `npm ci`):
 * the fast local copy of what CI fails on, run before a change enters Git.
 *
 *  1. the lint (`vp lint --deny-warnings`, type-aware), as CI runs it,
 *     when a script (or how scripts are linted) is staged, with any
 *     warning a failure;
 *  2. the static security tests: `test/security.test.mjs`,
 *     `test/closed-loop.test.mjs` and `test/bundle.test.mjs`, after
 *     building `src/` as `npm test` does (they read what ships), when
 *     anything they read is staged;
 *  3. Semgrep on the staged files, when `semgrep` is installed; without
 *     it, or when it cannot run (offline, say), a one-line note.
 *
 * It reads the files as they are in the working tree, so a file staged in
 * part is checked as it is on disk; the hook names any such file. CI
 * checks the commit itself again. A few seconds in all; the full
 * `npm test` and the end-to-end run stay in CI.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const started = Date.now();

const gitFiles = (...args) =>
  execFileSync("git", [...args, "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);

/* What the commit changes, deletions included (they decide which checks
   run: deleting a module can break what imports it), and of that what is
   on disk to scan. NUL-separated, so that any file name is read whole. */
const changed = gitFiles("diff", "--cached", "--name-only");
if (!changed.length) process.exit(0);
const staged = changed.filter((f) => existsSync(join(root, f)));

/* Staged files with more changes on disk: the checks read the disk copy. */
const unstaged = new Set(gitFiles("diff", "--name-only"));
const partly = staged.filter((f) => unstaged.has(f));
if (partly.length)
  console.log(
    `pre-commit: checking the working-tree copy of ${partly.join(", ")}, which has changes that are not staged`,
  );

let failed = false;
/* quiet: the output only when it fails. Returns the exit status. */
function run(label, cmd, args, { quiet = false } = {}) {
  console.log(`pre-commit: ${label}`);
  const r = spawnSync(cmd, args, {
    cwd: root,
    stdio: quiet ? "pipe" : "inherit",
    encoding: "utf8",
  });
  const status = r.error ? -1 : r.status;
  if (status !== 0 && quiet)
    process.stderr.write(`${r.stdout || ""}${r.stderr || ""}`);
  return status;
}
function must(label, cmd, args, opts) {
  if (run(label, cmd, args, opts) !== 0) {
    failed = true;
    console.error(`pre-commit: ${label}: failed`);
  }
}

/* 1. the lint, when a script (or how scripts are linted) is staged. The whole repository, exactly as
   CI runs it: about a second, and the same answer. Named files alone are
   linted with different type information (a file outside tsconfig.json's
   projects gets type-aware rules CI does not apply to it), so the hook
   and CI could disagree. Vite+'s command is a Node script, run with this
   Node, so it works the same on every system. */
const vp = join(root, "node_modules", "vite-plus", "bin", "vp");
/* a script, or what changes how scripts are linted (types, packages, the
   lint configuration) */
const LINTED =
  /(\.[cm]?[jt]sx?$|^tsconfig\.json$|^package(-lock)?\.json$|^\.?oxlintrc)/;
if (changed.some((f) => LINTED.test(f))) {
  if (!existsSync(vp)) {
    console.error("pre-commit: Vite+ is not installed. Run `npm ci` first.");
    process.exit(1);
  }
  must("lint", process.execPath, [vp, "lint", "--deny-warnings"]);
}

/* 2. the static security tests, on the built src/, when anything they
   read is staged: src/ and the manifest, what builds src/ (the build
   scripts and their configuration, the packages), or the tests themselves */
const READ_BY_TESTS =
  /^(src\/|manifest\.json$|scripts\/build-pages\.mjs$|scripts\/lib\/pages\.mjs$|vite[\w.]*\.config\.ts$|tsconfig\.json$|package(-lock)?\.json$|test\/(security|closed-loop|bundle)\.test\.mjs$)/;
if (changed.some((f) => READ_BY_TESTS.test(f))) {
  must(
    "build src/",
    process.execPath,
    [join(root, "scripts", "build-pages.mjs")],
    { quiet: true },
  );
  must(
    "static security tests",
    process.execPath,
    [
      "--test",
      "test/security.test.mjs",
      "test/closed-loop.test.mjs",
      "test/bundle.test.mjs",
    ],
    { quiet: true },
  );
}

/* 3. Semgrep, when it is installed, on what is on disk: only findings the
   commit adds (compared with HEAD), so an old finding in a file the commit
   touches is CI's to report, not a reason to refuse this commit. Its JSON
   report decides: findings fail the commit; no clean report (not
   installed, no network for the rules, a crash, errors in the report) is
   not a verdict on the change, so it is noted and skipped. */
if (staged.length)
  console.log(`pre-commit: semgrep (${staged.length} file(s))`);
const sg = staged.length
  ? spawnSync(
      "semgrep",
      [
        "scan",
        "--config",
        "p/default",
        "--metrics=off",
        "--baseline-commit",
        "HEAD",
        "--json",
        "--quiet",
        "--",
        ...staged,
      ],
      { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    )
  : null;
let report = null;
try {
  report = !sg || sg.error ? null : JSON.parse(sg.stdout);
} catch {
  /* no report */
}
const ran =
  report &&
  Array.isArray(report.results) &&
  (sg.status === 0 || sg.status === 1) &&
  !(report.errors || []).some((e) => e?.level === "error");
if (!sg) {
  /* nothing on disk to scan: the commit only deletes */
} else if (sg.error?.code === "ENOENT") {
  console.log(
    "pre-commit: semgrep is not installed, so skipped (https://semgrep.dev/docs/getting-started/)",
  );
} else if (!ran) {
  console.log(
    `pre-commit: semgrep could not run (exit ${sg.status ?? "none"}; offline?), so skipped`,
  );
} else if (report.results.length) {
  failed = true;
  for (const r of report.results)
    console.error(
      `  ${r.path}:${r.start?.line ?? "?"} ${r.check_id}\n    ${String(r.extra?.message ?? "").split("\n")[0]}`,
    );
  console.error(
    `pre-commit: semgrep: ${report.results.length} finding(s) above`,
  );
}

console.log(
  `pre-commit: ${failed ? "failed" : "passed"} in ${((Date.now() - started) / 1000).toFixed(1)}s`,
);
process.exit(failed ? 1 : 0);
