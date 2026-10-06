#!/usr/bin/env node
/**
 * Publish the staged patch to teachers, after maintainers have tested it.
 *
 *   node scripts/publish-staged.mjs --version 0.8.5
 *
 * Publishes only if the store's staged submission is exactly that version:
 * a maintainer publishes what was tested, never whatever happens to be
 * staged. A staged item is published without a second review.
 */
import { publishStaged } from "./lib/cws.mjs";
import { storeConfig } from "./lib/store-env.mjs";

const i = process.argv.indexOf("--version");
const version = i !== -1 ? process.argv[i + 1] : "";
if (!/^\d+(\.\d+){0,3}$/.test(version || "")) {
  console.error("usage: node scripts/publish-staged.mjs --version x.y.z");
  process.exit(1);
}
const cfg = storeConfig(process.env);
if (!cfg.configured) {
  console.error(
    `::error::Chrome Web Store not configured (missing: ${cfg.missing.join(", ")}) — nothing was published.`,
  );
  process.exit(1);
}
try {
  const token = await cfg.token(fetch);
  const r = await publishStaged({
    token,
    publisherId: cfg.publisherId,
    itemId: cfg.itemId,
    version,
    fetchImpl: fetch,
  });
  console.log(`published ${r.version}: ${r.state || "ok"}`);
} catch (e) {
  console.error(`::error::${e.message}`);
  process.exit(1);
}
