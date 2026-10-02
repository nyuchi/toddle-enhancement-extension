#!/usr/bin/env node
/**
 * Upload and publish a build to the Chrome Web Store (API v2).
 *
 * Needs the listing's ids and one way to sign in. Without them it skips, so a
 * fork or a repo not wired up yet still gets a working zip release:
 *
 *   CWS_PUBLISHER_ID   Developer Dashboard → Account (publisher id)
 *   CWS_EXTENSION_ID   the item id from the dashboard / store URL
 *
 *   and either
 *   CWS_ACCESS_TOKEN   an access token for a service account the dashboard
 *                      knows (release.yml gets one with
 *                      google-github-actions/auth — no stored key needed)
 *   or
 *   CWS_CLIENT_ID, CWS_CLIENT_SECRET, CWS_REFRESH_TOKEN
 *                      an OAuth client (Desktop app) and a refresh token for
 *                      the account that owns the listing
 *
 * CWS_PUBLISH_TARGET: "default" (live once approved) or "staged" (approved,
 * then waits for you to press Publish in the dashboard). Default "default".
 *
 *   node scripts/publish-cws.mjs dist/toddle-enhancement-extension-0.8.1.zip
 *
 * --required turns "not configured" from a skip into a failure. The release
 * retry (release.yml, republish_store) passes it: the store step is the only
 * thing that run does, so skipping it must not look like success.
 */
import { readFileSync } from "node:fs";
import { exchangeRefreshToken, uploadAndPublish } from "./lib/cws.mjs";

const args = process.argv.slice(2);
const required = args.includes("--required");
const [zipPath] = args.filter((a) => a !== "--required");
if (!zipPath) {
  console.error(
    "usage: node scripts/publish-cws.mjs [--required] <path-to-zip>",
  );
  process.exit(1);
}

const env = process.env;
const publisherId = env.CWS_PUBLISHER_ID;
const itemId = env.CWS_EXTENSION_ID;
const haveRefresh =
  env.CWS_CLIENT_ID && env.CWS_CLIENT_SECRET && env.CWS_REFRESH_TOKEN;

if (!publisherId || !itemId || !(env.CWS_ACCESS_TOKEN || haveRefresh)) {
  const missing = [
    !publisherId && "CWS_PUBLISHER_ID",
    !itemId && "CWS_EXTENSION_ID",
    !(env.CWS_ACCESS_TOKEN || haveRefresh) &&
      "a sign-in (service account, or CWS_CLIENT_ID/SECRET/REFRESH_TOKEN)",
  ].filter(Boolean);
  if (required) {
    console.error(
      `::error::Chrome Web Store not configured (missing: ${missing.join(", ")}) — nothing was published.`,
    );
    process.exit(1);
  }
  console.log(
    `Chrome Web Store not configured (missing: ${missing.join(", ")}) — skipping the store publish.`,
  );
  process.exit(0);
}

const target = (env.CWS_PUBLISH_TARGET || "default").trim();
if (!["default", "staged"].includes(target)) {
  console.error(
    `CWS_PUBLISH_TARGET must be "default" or "staged", not "${target}"`,
  );
  process.exit(1);
}

try {
  const token =
    env.CWS_ACCESS_TOKEN ||
    (await exchangeRefreshToken(
      {
        clientId: env.CWS_CLIENT_ID,
        clientSecret: env.CWS_CLIENT_SECRET,
        refreshToken: env.CWS_REFRESH_TOKEN,
      },
      fetch,
    ));
  const result = await uploadAndPublish({
    token,
    publisherId,
    itemId,
    zip: readFileSync(zipPath),
    target,
    fetchImpl: fetch,
    log: (m) => console.log(m),
  });
  /* Review is asynchronous: success here means "submitted", not "live". */
  console.log(
    `submitted ${result.version || "the build"} for review (${result.publishType}): ${result.state || "ok"}`,
  );
  for (const w of result.warnings)
    console.log(
      `::warning::store: ${w.reason || ""} ${w.description || ""}`.trim(),
    );
} catch (e) {
  console.error(`::error::${e.message}`);
  process.exit(1);
}
