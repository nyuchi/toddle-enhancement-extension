/**
 * CHANGELOG.md's "## Unreleased" section, as notes.
 *
 * Pull requests into staging add their notes under "## Unreleased". Nothing is
 * committed back to staging when a patch is tagged, so the section only ever
 * grows until staging is released to main; a patch's own notes are the ones
 * added since the previous tag (added()).
 *
 * A note is one bullet: a line starting "- " and the indented lines under it.
 * Notes are grouped by the "### " heading above them (Added, Changed, Fixed).
 */

/** The text of the "## Unreleased" section, or null when there is none. */
export function unreleasedSection(text) {
  const lines = String(text || "").split("\n");
  const start = lines.findIndex((l) => /^## Unreleased\s*$/.test(l));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++)
    if (lines[i].startsWith("## ")) {
      end = i;
      break;
    }
  return lines.slice(start + 1, end).join("\n");
}

/** [{ heading, note }] for every bullet in the Unreleased section. */
export function notes(text) {
  const section = unreleasedSection(text);
  if (section === null) return [];
  const out = [];
  let heading = "";
  let current = null;
  for (const line of section.split("\n")) {
    if (line.startsWith("### ")) {
      heading = line.replace(/^### /, "").trim();
      current = null;
    } else if (line.startsWith("- ")) {
      current = { heading, note: line };
      out.push(current);
    } else if (current && /^\s+\S/.test(line)) {
      current.note += "\n" + line;
    } else if (!line.trim()) {
      // a blank line between notes: the next bullet or heading decides
    } else {
      current = null; // prose between notes is not part of any note
    }
  }
  return out.map((n) => ({ heading: n.heading, note: n.note.trimEnd() }));
}

/** The notes in `after` that were not in `before`, in order. */
export function added(before, after) {
  const seen = new Set(notes(before).map((n) => n.note));
  return notes(after).filter((n) => !seen.has(n.note));
}

/** Notes as Markdown, grouped under their headings. */
export function render(list) {
  const out = [];
  let heading = null;
  for (const n of list) {
    if (n.heading !== heading) {
      if (out.length) out.push("");
      if (n.heading) out.push(`### ${n.heading}`, "");
      heading = n.heading;
    }
    out.push(n.note);
  }
  return out.join("\n");
}

/** `text` as a regular expression that matches it literally: every
    character a regular expression gives meaning to, escaped. */
export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* Every release's notes have a Security section: what the release's
   security review found, and what changed for the safety of the data the
   extension touches ("Nothing changed" is an answer). Teachers and schools
   asked to see it. */
export function securitySection(log, version) {
  const start = log.search(
    new RegExp("^## " + escapeRegExp(version) + "\\s*$", "m"),
  );
  if (start < 0) return false;
  const rest = log.slice(start).split("\n").slice(1).join("\n");
  const end = rest.search(/^## /m);
  const section = end < 0 ? rest : rest.slice(0, end);
  return /^### Security\s*$/m.test(section);
}
