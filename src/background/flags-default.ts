/**
 * The update from 0.8.2 or earlier (the background worker, worker.ts): up
 * to and including 0.8.2, student flags were hidden by default, the key
 * staying absent unless a teacher showed them. Since then absent means
 * shown.
 */
const LAST_HIDDEN_BY_DEFAULT = [0, 8, 2];

/** Is `version` ("a.b.c") 0.8.2 or earlier? Anything that cannot be read
    as a version counts as earlier: an update keeps flags covered. Pure. */
export function hidByDefault(version: unknown): boolean {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?(?:\.\d+)?$/.exec(
    String((version as string | null | undefined) || ""),
  );
  if (!m) return true;
  const v = [Number(m[1]), Number(m[2]), Number(m[3] || 0)];
  for (let i = 0; i < 3; i++)
    if (v[i] !== LAST_HIDDEN_BY_DEFAULT[i])
      return v[i]! < LAST_HIDDEN_BY_DEFAULT[i]!;
  return true;
}
