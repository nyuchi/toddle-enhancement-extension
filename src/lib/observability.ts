/**
 * N8 assurance, kept on the teacher's machine.
 *
 * Mzizi's observability API (`log`, `measure`), with the console as its only
 * sink, plus a short in-memory record of recent events for "Copy diagnostics"
 * in the toolbar menu. Nothing here sends anything anywhere: the extension's
 * closed loop (test/closed-loop.test.mjs) holds, and the record is lost when
 * the page closes.
 *
 * The record keeps the level, the module, the message and an error's name and
 * message, and NOT the structured `data`: data can carry what a component was
 * showing (a student's name, a class), and a diagnostics report a teacher
 * pastes into a feedback form must never carry student data.
 */

type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogContext {
  module?: string;
  data?: Record<string, unknown>;
  error?: Error;
  traceId?: string;
}

export interface LogEntry {
  at: number;
  level: LogLevel;
  module: string;
  message: string;
  error?: string;
}

/** How many events the record keeps; the oldest go first. */
export const RECORD_SIZE = 200;

const record: LogEntry[] = [];

/* The console, looked up on each call (so a page or a test that replaces a
   method is honoured). */
function sink(level: LogLevel, parts: unknown[]) {
  // eslint-disable-next-line no-console -- the console is this logger's sink
  console[level](...parts);
}

function emit(level: LogLevel, message: string, ctx?: LogContext) {
  const module = ctx?.module ?? "";
  record.push({
    at: Date.now(),
    level,
    module,
    message,
    ...(ctx?.error ? { error: `${ctx.error.name}: ${ctx.error.message}` } : {}),
  });
  if (record.length > RECORD_SIZE)
    record.splice(0, record.length - RECORD_SIZE);

  const tag = module ? `[mzizi:${module}]` : "[mzizi]";
  const parts: unknown[] = [`${tag} ${level.toUpperCase()} ${message}`];
  if (ctx?.traceId) parts.push(`[trace:${ctx.traceId}]`);
  if (ctx?.data) parts.push(ctx.data);
  if (ctx?.error) parts.push(ctx.error);
  sink(level, parts);
}

export const log = {
  debug: (message: string, ctx?: LogContext) => emit("debug", message, ctx),
  info: (message: string, ctx?: LogContext) => emit("info", message, ctx),
  warn: (message: string, ctx?: LogContext) => emit("warn", message, ctx),
  error: (message: string, ctx?: LogContext) => emit("error", message, ctx),
};

/** Time a sync or async function, logging how long it took. */
export async function measure<T>(
  label: string,
  fn: () => T | Promise<T>,
  ctx?: LogContext,
): Promise<T> {
  const start = performance.now();
  try {
    const result = await fn();
    log.info(
      `${label} completed in ${Math.round(performance.now() - start)}ms`,
      {
        ...ctx,
        module: ctx?.module ?? "perf",
      },
    );
    return result;
  } catch (error) {
    log.error(
      `${label} failed after ${Math.round(performance.now() - start)}ms`,
      {
        ...ctx,
        module: ctx?.module ?? "perf",
        error: error instanceof Error ? error : new Error(String(error)),
      },
    );
    throw error;
  }
}

/** The recent events, oldest first: for "Copy diagnostics". */
export function recent(): readonly LogEntry[] {
  return record.slice();
}

/** The recent events as plain text, one per line. */
export function diagnostics(): string {
  return record
    .map((e) => {
      const time = new Date(e.at).toISOString();
      const where = e.module ? ` ${e.module}` : "";
      const err = e.error ? ` (${e.error})` : "";
      return `${time} ${e.level}${where}: ${e.message}${err}`;
    })
    .join("\n");
}

/** For tests. */
export function clearRecord() {
  record.length = 0;
}
