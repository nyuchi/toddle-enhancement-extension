/**
 * Tests for scripts/lib/changelog.mjs: a staging patch's notes are the
 * "## Unreleased" notes added since the previous tag.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  added,
  escapeRegExp,
  notes,
  render,
  securitySection,
  unreleasedSection,
} from "../scripts/lib/changelog.mjs";

const at = (body) =>
  [
    "# Changelog",
    "",
    "Intro.",
    "",
    "## Unreleased",
    "",
    body,
    "",
    "## 0.8.2",
    "",
    "### Fixed",
    "",
    "- old note",
  ].join("\n");

const one = ["### Fixed", "", "- **A fix.** Over", "  two lines."].join("\n");
const two = [
  "### Added",
  "",
  "- **New thing.**",
  "",
  "### Fixed",
  "",
  "- **A fix.** Over",
  "  two lines.",
].join("\n");

test("the Unreleased section ends at the next version", () => {
  assert.match(unreleasedSection(at(one)), /A fix/);
  assert.doesNotMatch(unreleasedSection(at(one)), /old note/);
  assert.equal(unreleasedSection("## 0.8.2\n- x"), null);
});

test("a note is a bullet with its indented lines, under its heading", () => {
  assert.deepEqual(notes(at(one)), [
    { heading: "Fixed", note: "- **A fix.** Over\n  two lines." },
  ]);
  assert.deepEqual(notes("no section"), []);
});

test("a patch's notes are only those added since the previous tag", () => {
  assert.deepEqual(
    added(at(one), at(two)).map((n) => n.note),
    ["- **New thing.**"],
  );
  /* no Unreleased section at the previous tag: everything is new */
  assert.equal(added("## 0.8.2\n- old note", at(two)).length, 2);
  /* nothing added */
  assert.deepEqual(added(at(two), at(two)), []);
});

test("notes render grouped under their headings", () => {
  assert.equal(
    render(notes(at(two))),
    "### Added\n\n- **New thing.**\n\n### Fixed\n\n- **A fix.** Over\n  two lines.",
  );
});

test("escapeRegExp: a version is matched literally", () => {
  const re = new RegExp(`^## ${escapeRegExp("1.2.3")}$`);
  assert.ok(re.test("## 1.2.3"));
  assert.ok(!re.test("## 1x2y3"));
  assert.equal(escapeRegExp("a.b*c\\d[e]"), "a\\.b\\*c\\\\d\\[e\\]");
});

test("a release's notes must have a Security section, in that release's own section", () => {
  const log = [
    "## Unreleased",
    "",
    "## 0.17.0",
    "",
    "### Added",
    "",
    "- **New.**",
    "",
    "### Security",
    "",
    "- **Reviewed.** Nothing changed.",
    "",
    "## 0.16.0",
    "",
    "### Fixed",
    "",
    "- **A fix.**",
  ].join("\n");
  assert.equal(securitySection(log, "0.17.0"), true);
  /* the next release's Security heading does not count for this one */
  assert.equal(securitySection(log, "0.16.0"), false);
  assert.equal(securitySection(log, "0.18.0"), false);
  assert.equal(
    securitySection(log.replace("### Security", "### Securities"), "0.17.0"),
    false,
  );
});
