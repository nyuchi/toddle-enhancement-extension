#!/usr/bin/env node
/**
 * Upload and publish a build to the Chrome Web Store.
 *
 * Runs only when all four secrets are present, so a fork or a repo that has not
 * been wired up yet still gets a working zip release instead of a red build:
 *
 *   CWS_EXTENSION_ID   the item id from the Web Store dashboard URL
 *   CWS_CLIENT_ID      OAuth client (Desktop app) from Google Cloud
 *   CWS_CLIENT_SECRET  …its secret
 *   CWS_REFRESH_TOKEN  a refresh token for that client, scoped to
 *                      https://www.googleapis.com/auth/chromewebstore
 *
 * CWS_PUBLISH_TARGET may be "default" (everyone who can see the listing) or
 * "trustedTesters". It defaults to "default".
 *
 *   node scripts/publish-cws.mjs dist/toddle-enhancement-extension-0.5.0.zip
 */
import { readFileSync } from "node:fs";

const [zipPath] = process.argv.slice(2);
if (!zipPath) {
  console.error("usage: node scripts/publish-cws.mjs <path-to-zip>");
  process.exit(1);
}

const {
  CWS_EXTENSION_ID: itemId,
  CWS_CLIENT_ID: clientId,
  CWS_CLIENT_SECRET: clientSecret,
  CWS_REFRESH_TOKEN: refreshToken,
  CWS_PUBLISH_TARGET: publishTarget = "default",
} = process.env;

if (!itemId || !clientId || !clientSecret || !refreshToken) {
  console.log(
    "Chrome Web Store secrets not configured — skipping the store publish.",
  );
  process.exit(0);
}

async function accessToken() {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const body = await response.json();
  if (!response.ok || !body.access_token) {
    throw new Error(
      `token exchange failed (${response.status}): ${JSON.stringify(body)}`,
    );
  }
  return body.access_token;
}

const token = await accessToken();
const auth = { authorization: `Bearer ${token}`, "x-goog-api-version": "2" };

const upload = await fetch(
  `https://www.googleapis.com/upload/chromewebstore/v1.1/items/${itemId}?uploadType=media`,
  { method: "PUT", headers: auth, body: readFileSync(zipPath) },
);
const uploaded = await upload.json();
if (!upload.ok || uploaded.uploadState === "FAILURE") {
  throw new Error(
    `upload failed (${upload.status}): ${JSON.stringify(uploaded)}`,
  );
}
console.log(`uploaded: ${uploaded.uploadState || upload.status}`);

const publish = await fetch(
  `https://www.googleapis.com/chromewebstore/v1.1/items/${itemId}/publish?publishTarget=${publishTarget}`,
  { method: "POST", headers: { ...auth, "content-length": "0" } },
);
const published = await publish.json();
if (!publish.ok) {
  throw new Error(
    `publish failed (${publish.status}): ${JSON.stringify(published)}`,
  );
}

/* Review is asynchronous: a successful call means "queued", not "live". Saying
   so here keeps the release notes honest about when teachers actually get it. */
console.log(
  `publish queued for "${publishTarget}": ${JSON.stringify(published.status || published)}`,
);
if (Array.isArray(published.itemError) && published.itemError.length) {
  console.error(
    "store reported item errors:",
    JSON.stringify(published.itemError, null, 2),
  );
  process.exit(1);
}
