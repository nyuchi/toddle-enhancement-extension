#!/usr/bin/env node
/**
 * Where the Chrome Web Store item stands, as JSON on stdout:
 *
 *   { "configured": true,
 *     "submitted": { "state": "STAGED", "version": "0.8.5" },
 *     "published": { "state": "PUBLISHED", "version": "0.8.4" } }
 *
 * Not configured: { "configured": false, "missing": [...] }, exit 0, so the
 * scheduled check can say so instead of failing.
 */
import { fetchStatus } from "./lib/cws.mjs";
import { storeConfig } from "./lib/store-env.mjs";

const cfg = storeConfig(process.env);
if (!cfg.configured) {
  process.stdout.write(
    JSON.stringify({ configured: false, missing: cfg.missing }) + "\n",
  );
  process.exit(0);
}
try {
  const token = await cfg.token(fetch);
  const status = await fetchStatus({
    token,
    publisherId: cfg.publisherId,
    itemId: cfg.itemId,
    fetchImpl: fetch,
  });
  process.stdout.write(JSON.stringify({ configured: true, ...status }) + "\n");
} catch (e) {
  console.error(`::error::${e.message}`);
  process.exit(1);
}
