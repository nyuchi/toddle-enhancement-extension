#!/usr/bin/env node
/**
 * The pre-commit hook (.githooks/pre-commit, turned on by `npm ci`):
 * the fast local copy of what CI fails on, run before a change enters Git.
 *
 *  1. the lint (`vp lint --deny-warnings`, type-aware), as CI runs it,
 *     when a script is staged, with any warning a failure;
 *  2. the static security tests: `test/security.test.mjs`,
 *     `test/closed-loop.test.mjs` and `test/bundle.test.mjs`, after
 *     building `src/` as `npm test` does (they read what ships);
 *  3. Semgrep on the staged files, when `semgrep` is installed; without
 *     it, a one-line note and nothing else.
 *
 * It reads the files as they are in the working tree, so a file staged in
 * part is checked as it is on disk. CI checks every file again. A few
 * seconds in all; the full `npm test` and the end-to-end run stay in CI.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const started = Date.now();

/* What is staged: added, copied, modified or renamed, NUL-separated so
   that any file name is read whole. */
const staged = execFileSync(
  "git",
  ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"],
  { cwd: root, encoding: "utf8" },
)
  .split("\0")
  .filter((f) => f && existsSync(join(root, f)));
if (!staged.length) process.exit(0);

let failed = false;
/* quiet: the output only when it fails */
function run(label, cmd, args, { quiet = false } = {}) {
  console.log(`pre-commit: ${label}`);
  const r = spawnSync(cmd, args, {
    cwd: root,
    stdio: quiet ? "pipe" : "inherit",
    encoding: "utf8",
  });
  if (r.error || r.status !== 0) {
    failed = true;
    if (quiet) process.stderr.write(`${r.stdout || ""}${r.stderr || ""}`);
    console.error(`pre-commit: ${label}: failed`);
  }
}

/* 1. the lint, when a script is staged. The whole repository, exactly as
   CI runs it: about a second, and the same answer. Named files alone are
   linted with different type information (a file outside tsconfig.json's
   projects gets type-aware rules CI does not apply to it), so the hook
   and CI could disagree. */
const vp = join(root, "node_modules", ".bin", "vp");
const scripts = staged.filter((f) => /\.[cm]?[jt]sx?$/.test(f));
if (scripts.length) {
  if (!existsSync(vp)) {
    console.error("pre-commit: Vite+ is not installed. Run `npm ci` first.");
    process.exit(1);
  }
  run(`lint (${scripts.length} script(s) staged)`, vp, [
    "lint",
    "--deny-warnings",
  ]);
}

/* 2. the static security tests, on the built src/ */
run(
  "build src/",
  process.execPath,
  [join(root, "scripts", "build-pages.mjs")],
  { quiet: true },
);
run(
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

/* 3. Semgrep, when it is installed */
const onPath = (name) =>
  (process.env.PATH || "")
    .split(delimiter)
    .some((d) => d && existsSync(join(d, name)));
if (onPath("semgrep")) {
  run(`semgrep (${staged.length} file(s))`, "semgrep", [
    "scan",
    "--config",
    "p/default",
    "--metrics=off",
    "--error",
    "--quiet",
    "--",
    ...staged,
  ]);
} else {
  console.log(
    "pre-commit: semgrep is not installed, so skipped (https://semgrep.dev/docs/getting-started/)",
  );
}

console.log(
  `pre-commit: ${failed ? "failed" : "passed"} in ${((Date.now() - started) / 1000).toFixed(1)}s`,
);
process.exit(failed ? 1 : 0);
