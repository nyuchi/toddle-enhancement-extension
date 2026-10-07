#!/usr/bin/env node
/**
 * Turns on this repository's Git hooks (`.githooks/`) in this clone.
 * `npm ci` and `npm install` run it, as `prepare`.
 *
 * All it does is set `core.hooksPath` to `.githooks` in this clone's own
 * `.git/config`: it enables hooks and bypasses nothing. It leaves alone a
 * clone that already points `core.hooksPath` somewhere else (saying so), and
 * does nothing outside a Git clone of this repository (a packed copy, or no
 * git at all), so an install never fails on it.
 *
 * The hook itself is scripts/pre-commit.mjs. docs/development.md says what
 * it runs.
 */
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = ".githooks";

const git = (...args) =>
  execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

let top = "";
try {
  top = git("rev-parse", "--show-toplevel");
} catch {
  /* not a Git clone, or no git: nothing to turn on */
}

if (top && realpathSync(top) === realpathSync(root)) {
  let current = "";
  try {
    current = git("config", "--local", "--get", "core.hooksPath");
  } catch {
    /* unset */
  }
  if (!current) {
    git("config", "--local", "core.hooksPath", HOOKS);
    console.log(`git hooks: on (${HOOKS}/, see docs/development.md)`);
  } else if (current !== HOOKS) {
    console.log(
      `git hooks: core.hooksPath is ${current}; left as it is. ` +
        `This repository's hooks are in ${HOOKS}/ (docs/development.md).`,
    );
  }
}
