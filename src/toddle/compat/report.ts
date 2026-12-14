/**
 * A compatibility report, from the record (record.ts): per feature, green,
 * amber or red; per contract, ok, missing, changed or not checked, with the
 * masked shape that was seen. What "Copy report" copies and "Send report"
 * sends (src/pages/shared/compat.ts). Pure, and everything in it went
 * through mask.ts: no student data can be in it.
 */
import {
  CONTRACTS,
  FEATURES,
  type FeatureId,
  contract,
} from "@/toddle/contract";

import { type ShapeValue, cleanShape } from "./mask";
import type { Check, CompatRecord } from "./record";

export type Level = "green" | "amber" | "red" | "grey";

/** How one check counts: ok is green; broken is red for a contract the
    feature needs, amber for one it can do without, or when the feature
    still found what it needed (recovered). */
export function levelOf(id: string, c: Check | undefined): Level {
  if (!c) return "grey";
  if (c.s === "ok") return "green";
  if (c.recovered) return "amber";
  return contract(id)?.required ? "red" : "amber";
}

const RANK: Record<Level, number> = { grey: 0, green: 1, amber: 2, red: 3 };

export interface FeatureHealth {
  id: FeatureId;
  title: string;
  level: Level;
  /** when its newest check was made, 0 if never */
  checkedAt: number;
  /** the contracts that are not ok */
  problems: string[];
}

export function featureHealth(rec: CompatRecord): FeatureHealth[] {
  return FEATURES.map((f) => {
    let level: Level = "grey";
    let checkedAt = 0;
    const problems: string[] = [];
    for (const c of CONTRACTS) {
      if (c.feature !== f.id) continue;
      const check = rec.checks[c.id];
      if (!check) continue;
      const l = levelOf(c.id, check);
      if (RANK[l] > RANK[level]) level = l;
      if (check.at > checkedAt) checkedAt = check.at;
      if (check.s !== "ok") problems.push(c.id);
    }
    return { id: f.id, title: f.title, level, checkedAt, problems };
  });
}

/** One line for the toolbar menu. */
export function summary(rec: CompatRecord): { level: Level; text: string } {
  const h = featureHealth(rec);
  const red = h.filter((x) => x.level === "red");
  const amber = h.filter((x) => x.level === "amber");
  if (!h.some((x) => x.level !== "grey"))
    return { level: "grey", text: "Not checked yet: open Toddle to check" };
  if (red.length)
    return {
      level: "red",
      text: `${red.length === 1 ? "1 feature is" : `${red.length} features are`} paused: Toddle changed`,
    };
  if (amber.length)
    return {
      level: "amber",
      text: `Working, but Toddle changed something (${amber.length === 1 ? "1 feature" : `${amber.length} features`})`,
    };
  return { level: "green", text: "All working with Toddle" };
}

export interface ReportContract {
  id: string;
  kind: string;
  status: "ok" | "missing" | "changed" | "not checked";
  recovered?: true;
  path?: string;
  checked?: string;
  shape?: ShapeValue;
}

export interface Report {
  kind: "tee-compat-report";
  v: 1;
  extension: string;
  chrome: string;
  at: string;
  features: Record<string, Level>;
  contracts: ReportContract[];
}

/** The minute, as ISO text: when, never anything about who. */
const minute = (ms: number) =>
  ms > 0 ? new Date(Math.floor(ms / 60000) * 60000).toISOString() : "";

/** Chrome's major version, from its user agent: digits only. */
export function chromeVersion(ua: string): string {
  const m = /Chrome\/(\d{1,4})\./.exec(ua);
  return m ? m[1]! : "unknown";
}

export function buildReport(
  rec: CompatRecord,
  env: { version: string; userAgent: string; now: number },
): Report {
  const features: Record<string, Level> = {};
  for (const f of featureHealth(rec)) features[f.id] = f.level;
  return {
    kind: "tee-compat-report",
    v: 1,
    extension: /^[\d.]{1,20}$/.test(env.version) ? env.version : "unknown",
    chrome: chromeVersion(env.userAgent),
    at: minute(env.now),
    features,
    contracts: CONTRACTS.map((c) => {
      const check = rec.checks[c.id];
      if (!check) return { id: c.id, kind: c.kind, status: "not checked" };
      return {
        id: c.id,
        kind: c.kind,
        status: check.s,
        ...(check.recovered ? { recovered: true as const } : {}),
        path: check.p,
        checked: minute(check.at),
        ...(check.shape !== undefined
          ? { shape: cleanShape(check.shape) }
          : {}),
      };
    }),
  };
}

/** The report as text for the feedback form's message (at most `max`
    characters): the shapes of what is ok are dropped first, then every
    shape, so what changed always fits. */
export function reportText(r: Report, max = 4900): string {
  const tries: Report[] = [
    r,
    {
      ...r,
      contracts: r.contracts.map((c) =>
        c.status === "ok" ? { id: c.id, kind: c.kind, status: c.status } : c,
      ),
    },
    {
      ...r,
      contracts: r.contracts
        .filter((c) => c.status !== "not checked")
        .map((c) =>
          c.status === "ok" ? { id: c.id, kind: c.kind, status: c.status } : c,
        ),
    },
    /* only what is not ok, with what was seen of it */
    {
      ...r,
      contracts: r.contracts.filter(
        (c) => c.status !== "ok" && c.status !== "not checked",
      ),
    },
    {
      ...r,
      contracts: r.contracts
        .filter((c) => c.status !== "ok" && c.status !== "not checked")
        .map(({ shape: _s, ...c }) => c),
    },
  ];
  for (const t of tries) {
    const text = JSON.stringify(t);
    if (text.length <= max) return text;
  }
  return JSON.stringify({ ...r, contracts: [] }).slice(0, max);
}

const FEATURE_TITLE: Readonly<Record<string, string>> = Object.fromEntries(
  FEATURES.map((f) => [f.id, f.title]),
);

/** One plain-English line that leads a sent report, so it reads at a
    glance in an inbox: the version, what is paused or changed (with the
    checks behind it), what works, what was not checked. Only feature
    names, contract ids and statuses: nothing from the page. Pure. */
export function reportSummary(r: Report): string {
  const by = (l: Level) =>
    Object.keys(r.features).filter((id) => r.features[id] === l);
  const name = (id: string) => FEATURE_TITLE[id] ?? id;
  const why = (id: string) => {
    const ids = r.contracts
      .filter(
        (c) =>
          c.id.startsWith(id + ".") &&
          (c.status === "missing" || c.status === "changed"),
      )
      .map((c) => `${c.id} ${c.status}`);
    return ids.length ? ` (${ids.join(", ")})` : "";
  };
  const parts: string[] = [];
  const red = by("red");
  const amber = by("amber");
  if (red.length)
    parts.push("Paused: " + red.map((id) => name(id) + why(id)).join("; "));
  if (amber.length)
    parts.push(
      "Toddle changed something: " +
        amber.map((id) => name(id) + why(id)).join("; "),
    );
  const green = by("green");
  if (green.length) parts.push("Working: " + green.map(name).join(", "));
  const grey = by("grey");
  if (grey.length) parts.push("Not checked: " + grey.map(name).join(", "));
  const head =
    `Toddle compatibility report, extension ${r.extension} on Chrome ${r.chrome}` +
    (red.length || amber.length ? "" : ": all working");
  return [head, ...parts].join(". ") + ".";
}

/** What makes two reports the same, for sending once: every contract that
    is not ok, with what was seen. Empty when everything checked is ok. */
export function fingerprint(rec: CompatRecord): string {
  return Object.keys(rec.checks)
    .sort()
    .filter((id) => rec.checks[id]!.s !== "ok")
    .map((id) => {
      const c = rec.checks[id]!;
      return `${id}:${c.s}:${c.recovered ? 1 : 0}:${JSON.stringify(c.shape ?? null)}`;
    })
    .join("|");
}
