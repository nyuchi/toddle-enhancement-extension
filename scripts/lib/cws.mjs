/**
 * Chrome Web Store API v2: upload a package to an existing item and submit it
 * for review; read where the item stands; publish a staged item. (v1.1 is
 * switched off on 15 October 2026.)
 *
 *   POST https://chromewebstore.googleapis.com/upload/v2/publishers/{p}/items/{i}:upload
 *   GET  https://chromewebstore.googleapis.com/v2/publishers/{p}/items/{i}:fetchStatus
 *   POST https://chromewebstore.googleapis.com/v2/publishers/{p}/items/{i}:publish
 *
 * Kept free of process/env/fs so the test can drive it with a stub fetch.
 */

export const SCOPE = "https://www.googleapis.com/auth/chromewebstore";
const BASE = "https://chromewebstore.googleapis.com";

/** "publishers/{publisherId}/items/{itemId}", checked: both are opaque ids,
    and anything else in them would change the URL. */
export function itemName(publisherId, itemId) {
  for (const [label, v] of [
    ["publisher id", publisherId],
    ["item id", itemId],
  ])
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(String(v || "")))
      throw new Error(`invalid ${label}: ${JSON.stringify(v)}`);
  return `publishers/${publisherId}/items/${itemId}`;
}

/** A refresh token (an OAuth client of type Desktop app) for an access token.
    The other way in, a service account, arrives with an access token already
    (google-github-actions/auth), so needs none of this. */
export async function exchangeRefreshToken(
  { clientId, clientSecret, refreshToken },
  fetchImpl,
) {
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token)
    /* The token endpoint's error names what is wrong (invalid_grant: the
       refresh token expired or was revoked) and holds no secret. */
    throw new Error(
      `token exchange failed (${res.status}): ${body.error || "?"} ${body.error_description || ""}`.trim(),
    );
  return body.access_token;
}

/** One authorised call; throws with the store's own message on failure. */
function caller(token, fetchImpl) {
  const auth = { authorization: `Bearer ${token}` };
  return async (what, url, init) => {
    const res = await fetchImpl(url, {
      ...init,
      headers: { ...auth, ...(init.headers || {}) },
    });
    const text = await res.text();
    let body = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text.slice(0, 500) };
    }
    if (!res.ok)
      throw new Error(
        `${what} failed (${res.status}): ${JSON.stringify(body.error || body)}`,
      );
    return body;
  };
}

function revision(r) {
  const channels = (r && r.distributionChannels) || [];
  return {
    state: (r && r.state) || "",
    version: (channels[0] && channels[0].crxVersion) || "",
  };
}

/**
 * Where the item stands. `submitted` is the newest submission (PENDING_REVIEW,
 * STAGED once approved and held, REJECTED, CANCELLED, or PUBLISHED); an
 * empty state means nothing is in flight. `published` is what teachers have.
 */
export async function fetchStatus({ token, publisherId, itemId, fetchImpl }) {
  const name = itemName(publisherId, itemId);
  const st = await caller(token, fetchImpl)(
    "status",
    `${BASE}/v2/${name}:fetchStatus`,
    { method: "GET" },
  );
  return {
    submitted: revision(st.submittedItemRevisionStatus),
    published: revision(st.publishedItemRevisionStatus),
  };
}

/**
 * Publish the staged submission, and only the version a maintainer tested:
 * it must be STAGED and carry `version`. A staged item is published without a
 * second review.
 */
export async function publishStaged({
  token,
  publisherId,
  itemId,
  version,
  fetchImpl,
}) {
  const status = await fetchStatus({ token, publisherId, itemId, fetchImpl });
  const { state, version: staged } = status.submitted;
  if (state !== "STAGED")
    throw new Error(
      `nothing staged to publish: the latest submission is ${state || "none"}${staged ? ` (${staged})` : ""}`,
    );
  if (!version || staged !== version)
    throw new Error(
      `the staged version is ${staged || "unknown"}, not ${version || "(none given)"}: publish only what was tested`,
    );
  const name = itemName(publisherId, itemId);
  const pub = await caller(token, fetchImpl)(
    "publish",
    `${BASE}/v2/${name}:publish`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ publishType: "DEFAULT_PUBLISH" }),
    },
  );
  return { version: staged, state: pub.state || "" };
}

const done = (s) => /SUCCEEDED|SUCCESS/.test(String(s || ""));
const failed = (s) => /FAIL|NOT_FOUND/.test(String(s || ""));

/**
 * Upload, wait for processing, publish. Returns { version, state, warnings }.
 * Throws with the store's own message on anything but success.
 */
export async function uploadAndPublish({
  token,
  publisherId,
  itemId,
  zip,
  target = "default",
  fetchImpl,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  log = () => {},
  pollEveryMs = 5000,
  pollTimes = 60,
}) {
  const name = itemName(publisherId, itemId);
  const call = caller(token, fetchImpl);

  const up = await call(
    "upload",
    `${BASE}/upload/v2/${name}:upload?uploadType=media`,
    {
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: zip,
    },
  );
  let state = up.uploadState;
  let version = up.crxVersion || "";
  log(`uploaded: ${state || "?"}${version ? ` (${version})` : ""}`);

  for (let i = 0; !done(state) && !failed(state) && i < pollTimes; i++) {
    await sleep(pollEveryMs);
    const st = await call("status", `${BASE}/v2/${name}:fetchStatus`, {
      method: "GET",
    });
    state = st.lastAsyncUploadState || st.uploadState || state;
    log(`processing: ${state || "?"}`);
  }
  if (failed(state)) throw new Error(`upload was not accepted: ${state}`);
  if (!done(state))
    throw new Error(
      `upload still processing after ${(pollEveryMs * pollTimes) / 1000}s: ${state}`,
    );

  /* "default" publishes once approved; "staged" waits for a click in the
     dashboard after approval, the safer choice while a release is new. */
  const publishType =
    target === "staged" ? "STAGED_PUBLISH" : "DEFAULT_PUBLISH";
  const pub = await call("publish", `${BASE}/v2/${name}:publish`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ publishType }),
  });
  const warnings = (pub.warningInfo && pub.warningInfo.warnings) || [];
  return { version, state: pub.state || "", warnings, publishType };
}
