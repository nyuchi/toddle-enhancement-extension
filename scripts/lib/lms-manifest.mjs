/**
 * One manifest for every LMS the extension supports (docs/lms-adapters.md,
 * step 2): the shared manifest with each LMS's own part added in.
 *
 * An LMS's part is src/lms/<id>.manifest.json: the hosts it runs on and the
 * content scripts it injects there. Everything else (name, version, icons,
 * the toolbar menu, the worker, other permissions) is the one extension's.
 * The LMSs are listed in src/lms/adapters.json, the same list the
 * extension's own code reads (src/lms/active.ts).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The keys an LMS's part may set, and nothing else. */
export const LMS_KEYS = [
  "host_permissions",
  "optional_host_permissions",
  "content_scripts",
];

/** The ids of the LMSs the extension supports, in order. */
export function adapterIds(root) {
  const { adapters } = JSON.parse(
    readFileSync(join(root, "src/lms/adapters.json"), "utf8"),
  );
  if (
    !Array.isArray(adapters) ||
    !adapters.length ||
    !adapters.every((id) => /^[a-z][a-z0-9-]*$/.test(id))
  )
    throw new Error("src/lms/adapters.json: adapters must be LMS ids");
  return adapters;
}

/** An LMS's own part of the manifest. */
export function lmsPart(root, id) {
  return JSON.parse(
    readFileSync(join(root, `src/lms/${id}.manifest.json`), "utf8"),
  );
}

/** Every listed LMS's part, in order. */
export function lmsParts(root) {
  return adapterIds(root).map((id) => lmsPart(root, id));
}

/**
 * `base` with every LMS's part in it: the hosts of all of them (each once,
 * in order) and the content scripts of all of them. A key no part sets is
 * left out. Every other key is the base's, in the base's order. Pure.
 */
export function withLms(base, parts) {
  for (const part of parts)
    for (const key of Object.keys(part))
      if (!LMS_KEYS.includes(key))
        throw new Error(`an LMS's manifest part may not set "${key}"`);
  const m = structuredClone(base);
  for (const key of LMS_KEYS) {
    const lists = parts.flatMap((p) => (p[key] ? [p[key]] : []));
    if (!lists.length) {
      delete m[key];
      continue;
    }
    const all = structuredClone(lists.flat());
    m[key] = key === "content_scripts" ? all : [...new Set(all)];
  }
  return m;
}
