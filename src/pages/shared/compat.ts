/**
 * Toddle compatibility, on the extension's own pages: the record the Toddle
 * tabs keep (src/toddle/compat/record.ts), the report made from it
 * (report.ts), and sending it.
 *
 * A report goes through the feedback form, the extension's existing
 * connection to Nyuchi Learning (src/pages/menu/feedback.ts sendFeedback,
 * to the same Formspree form), as its message, under its own topic. No new
 * address, no new permission. It is sent only:
 *  - when the teacher presses "Send report" (on the licence page), or
 *  - when the teacher has switched on "Automatically send compatibility
 *    reports" (`teeCompatAuto`, off unless they do), and one of the
 *    extension's own pages opens while the record holds something new that
 *    is not ok: once per change (`teeCompatSent` keeps what was sent last),
 *    at most once an hour.
 * Never from a Toddle page, never from the background worker.
 */
import { COMPAT_TOPIC, sendFeedback, type SendResult } from "../menu/feedback";
import {
  COMPAT_KEY,
  readRecord,
  type CompatRecord,
} from "@/toddle/compat/record";
import {
  buildReport,
  fingerprint,
  reportSummary,
  reportText,
} from "@/toddle/compat/report";

export const AUTO_KEY = "teeCompatAuto";
export const SENT_KEY = "teeCompatSent";
export const AUTO_EVERY_MS = 60 * 60 * 1000;

export interface Stored {
  record: CompatRecord;
  auto: boolean;
  sent: { fp: string; at: number } | null;
}

export function readStored(got: Record<string, unknown> | undefined): Stored {
  const s = got?.[SENT_KEY] as { fp?: unknown; at?: unknown } | undefined;
  return {
    record: readRecord(got?.[COMPAT_KEY]),
    /* exactly true: anything else is off */
    auto: got?.[AUTO_KEY] === true,
    sent:
      s && typeof s.fp === "string" && typeof s.at === "number"
        ? { fp: s.fp, at: s.at }
        : null,
  };
}

export function loadStored(): Promise<Stored> {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get([COMPAT_KEY, AUTO_KEY, SENT_KEY], (got) =>
        resolve(readStored(got)),
      );
    } catch {
      resolve(readStored(undefined));
    }
  });
}

export function setAuto(on: boolean): Promise<void> {
  return chrome.storage.local.set({ [AUTO_KEY]: on === true });
}

/** The report's text, as "Copy report" copies it and a send sends it. */
export function reportFor(
  record: CompatRecord,
  version: string,
  now = Date.now(),
): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return reportText(buildReport(record, { version, userAgent: ua, now }));
}

/** The report as sent: one plain-English line, a blank line, then the
    report itself (the JSON "Copy report" copies), within the form's
    message limit. */
export function reportMessage(
  record: CompatRecord,
  version: string,
  now = Date.now(),
): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const r = buildReport(record, { version, userAgent: ua, now });
  const head = reportSummary(r).slice(0, 900);
  return head + "\n\n" + reportText(r, 4900 - head.length - 2);
}

/** Send the report through the feedback form, now. */
export async function sendReport(
  record: CompatRecord,
  version: string,
  fetchImpl?: typeof fetch,
): Promise<SendResult> {
  const result = await sendFeedback(
    { topic: COMPAT_TOPIC, message: reportMessage(record, version), email: "" },
    version,
    fetchImpl,
  );
  if (result.ok)
    await chrome.storage.local
      .set({ [SENT_KEY]: { fp: fingerprint(record), at: Date.now() } })
      .catch(() => {});
  return result;
}

/** Whether an automatic report is due: opted in, something not ok, not
    the one sent last, and not within the hour. Pure. */
export function autoDue(s: Stored, now: number): boolean {
  if (!s.auto) return false;
  const fp = fingerprint(s.record);
  if (!fp) return false;
  if (s.sent && s.sent.fp === fp) return false;
  if (s.sent && now - s.sent.at < AUTO_EVERY_MS) return false;
  return true;
}

/** On an extension page opening: send once, if the teacher opted in and
    a report is due. Resolves to whether one was sent. */
export async function autoSend(
  version: string,
  load: () => Promise<Stored> = loadStored,
  send: typeof sendReport = sendReport,
): Promise<boolean> {
  const s = await load();
  if (!autoDue(s, Date.now())) return false;
  /* claimed before it goes, so a second page opening meanwhile does not
     send it too; given back if it did not go */
  const claim = { fp: fingerprint(s.record), at: Date.now() };
  await chrome.storage.local.set({ [SENT_KEY]: claim }).catch(() => {});
  const r = await send(s.record, version);
  if (!r.ok)
    await chrome.storage.local
      .set({ [SENT_KEY]: s.sent ?? { fp: "", at: 0 } })
      .catch(() => {});
  return r.ok;
}
