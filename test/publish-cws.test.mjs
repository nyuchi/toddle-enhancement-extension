/* The Chrome Web Store publish (API v2), against a stub store: the exact
   calls, the waiting while a package is processed, and every failure path
   stopping the release rather than reporting success. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  itemName,
  exchangeRefreshToken,
  uploadAndPublish,
  fetchStatus,
  publishStaged,
} from "../scripts/lib/cws.mjs";

const json = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
  json: async () => body,
});

function store(script) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({
      url,
      method: init.method,
      headers: init.headers,
      body: init.body,
    });
    const next = script.shift();
    if (!next) throw new Error("unexpected call " + url);
    return typeof next === "function" ? next(url, init) : next;
  };
  return { calls, fetchImpl };
}

const base = {
  token: "tok",
  publisherId: "pub-1",
  itemId: "ofliokikjmkkdkinbdnadbjjdmkjdjfi",
  zip: Buffer.from("zip"),
  sleep: async () => {},
};
const P = "https://chromewebstore.googleapis.com";
const NAME = "publishers/pub-1/items/ofliokikjmkkdkinbdnadbjjdmkjdjfi";

test("uploads, then publishes, with the v2 calls exactly", async () => {
  const s = store([
    json(200, { uploadState: "SUCCEEDED", crxVersion: "0.8.1" }),
    json(200, { state: "PENDING_REVIEW" }),
  ]);
  const r = await uploadAndPublish({ ...base, fetchImpl: s.fetchImpl });
  assert.equal(s.calls.length, 2);
  assert.equal(
    s.calls[0].url,
    `${P}/upload/v2/${NAME}:upload?uploadType=media`,
  );
  assert.equal(s.calls[0].method, "POST");
  assert.equal(s.calls[0].headers.authorization, "Bearer tok");
  assert.equal(s.calls[1].url, `${P}/v2/${NAME}:publish`);
  assert.deepEqual(JSON.parse(s.calls[1].body), {
    publishType: "DEFAULT_PUBLISH",
  });
  assert.equal(r.version, "0.8.1");
  assert.equal(r.state, "PENDING_REVIEW");
});

test("staged: approved, then waits for a click in the dashboard", async () => {
  const s = store([json(200, { uploadState: "SUCCEEDED" }), json(200, {})]);
  await uploadAndPublish({ ...base, target: "staged", fetchImpl: s.fetchImpl });
  assert.deepEqual(JSON.parse(s.calls[1].body), {
    publishType: "STAGED_PUBLISH",
  });
});

test("waits while the store processes the package", async () => {
  const s = store([
    json(200, { uploadState: "UPLOAD_IN_PROGRESS" }),
    json(200, { lastAsyncUploadState: "IN_PROGRESS" }),
    json(200, { lastAsyncUploadState: "SUCCEEDED" }),
    json(200, { state: "PENDING_REVIEW" }),
  ]);
  await uploadAndPublish({ ...base, fetchImpl: s.fetchImpl });
  assert.equal(s.calls[1].url, `${P}/v2/${NAME}:fetchStatus`);
  assert.equal(s.calls[1].method, "GET");
  assert.equal(s.calls[3].url, `${P}/v2/${NAME}:publish`);
});

test("a rejected upload stops before publishing", async () => {
  const s = store([json(200, { uploadState: "FAILED" })]);
  await assert.rejects(
    uploadAndPublish({ ...base, fetchImpl: s.fetchImpl }),
    /not accepted: FAILED/,
  );
  assert.equal(s.calls.length, 1);
});

test("an upload that never finishes processing stops the release", async () => {
  const s = store([
    json(200, { uploadState: "UPLOAD_IN_PROGRESS" }),
    ...Array.from({ length: 3 }, () =>
      json(200, { lastAsyncUploadState: "IN_PROGRESS" }),
    ),
  ]);
  await assert.rejects(
    uploadAndPublish({ ...base, pollTimes: 3, fetchImpl: s.fetchImpl }),
    /still processing/,
  );
});

test("an HTTP error carries the store's own message", async () => {
  const s = store([
    json(403, { error: { message: "The caller does not have permission" } }),
  ]);
  await assert.rejects(
    uploadAndPublish({ ...base, fetchImpl: s.fetchImpl }),
    /upload failed \(403\).*does not have permission/,
  );
});

test("publish errors fail too", async () => {
  const s = store([
    json(200, { uploadState: "SUCCEEDED" }),
    json(400, { error: { message: "Item not publishable" } }),
  ]);
  await assert.rejects(
    uploadAndPublish({ ...base, fetchImpl: s.fetchImpl }),
    /publish failed \(400\)/,
  );
});

test("ids that would change the URL are refused", () => {
  assert.throws(() => itemName("pub/../x", "id"), /invalid publisher id/);
  assert.throws(() => itemName("pub", "id?x=1"), /invalid item id/);
  assert.throws(() => itemName("", "id"), /invalid publisher id/);
});

test("refresh-token sign-in: the error names the cause, never the secret", async () => {
  const s = store([
    json(400, {
      error: "invalid_grant",
      error_description: "Token has been expired or revoked.",
    }),
  ]);
  await assert.rejects(
    exchangeRefreshToken(
      {
        clientId: "cid",
        clientSecret: "SECRET-XYZ",
        refreshToken: "REFRESH-XYZ",
      },
      s.fetchImpl,
    ),
    (e) =>
      /invalid_grant/.test(e.message) &&
      !/SECRET-XYZ|REFRESH-XYZ/.test(e.message),
  );
});

test("unconfigured: the release skips the store instead of failing", () => {
  const r = spawnSync(process.execPath, ["scripts/publish-cws.mjs", "x.zip"], {
    env: { PATH: process.env.PATH },
    encoding: "utf8",
  });
  assert.equal(r.status, 0);
  assert.match(
    r.stdout,
    /not configured \(missing: CWS_PUBLISHER_ID, CWS_EXTENSION_ID/,
  );
});

test("--required: an unconfigured retry fails instead of skipping", () => {
  const r = spawnSync(
    process.execPath,
    ["scripts/publish-cws.mjs", "--required", "x.zip"],
    { env: { PATH: process.env.PATH }, encoding: "utf8" },
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not configured \(missing: CWS_PUBLISHER_ID/);
  assert.match(r.stderr, /nothing was published/);
});

test("release.yml: the store retry reuses the release, and cuts nothing", async () => {
  const { readFileSync } = await import("node:fs");
  const yml = readFileSync(".github/workflows/release.yml", "utf8");
  assert.match(yml, /republish_store:\n\s+description:[\s\S]*?type: boolean/);
  assert.match(
    yml,
    /release:\n\s+# [^\n]*\n\s+if: \$\{\{ !inputs\.republish_store \}\}/,
  );
  const job = yml.slice(
    yml.indexOf("  republish-store:"),
    yml.indexOf("\n  pages:\n    needs"),
  );
  assert.match(job, /if: \$\{\{ inputs\.republish_store \}\}/);
  assert.match(job, /gh release download "v\$version" --pattern "\$zip"/);
  assert.match(job, /google-github-actions\/auth@/);
  assert.match(job, /publish-cws\.mjs --required/);
  assert.doesNotMatch(job, /git tag|git push|gh release create|npm run build/);
});

/* ---------- the staging cadence: status, and publishing a staged patch ---------- */

const status = (submitted, published) =>
  json(200, {
    submittedItemRevisionStatus: submitted && {
      state: submitted[0],
      distributionChannels: [{ crxVersion: submitted[1] }],
    },
    publishedItemRevisionStatus: published && {
      state: published[0],
      distributionChannels: [{ crxVersion: published[1] }],
    },
  });

test("status: the newest submission and what teachers have", async () => {
  const s = store([status(["STAGED", "0.8.5"], ["PUBLISHED", "0.8.4"])]);
  const r = await fetchStatus({ ...base, fetchImpl: s.fetchImpl });
  assert.equal(s.calls[0].url, `${P}/v2/${NAME}:fetchStatus`);
  assert.equal(s.calls[0].method, "GET");
  assert.deepEqual(r, {
    submitted: { state: "STAGED", version: "0.8.5" },
    published: { state: "PUBLISHED", version: "0.8.4" },
  });
  const none = store([status(null, ["PUBLISHED", "0.8.4"])]);
  assert.deepEqual(
    (await fetchStatus({ ...base, fetchImpl: none.fetchImpl })).submitted,
    { state: "", version: "" },
  );
});

test("publishing the staged patch: only the tested version, only when staged", async () => {
  const ok = store([
    status(["STAGED", "0.8.5"]),
    json(200, { state: "PUBLISHED" }),
  ]);
  const r = await publishStaged({
    ...base,
    version: "0.8.5",
    fetchImpl: ok.fetchImpl,
  });
  assert.equal(ok.calls[1].url, `${P}/v2/${NAME}:publish`);
  assert.deepEqual(JSON.parse(ok.calls[1].body), {
    publishType: "DEFAULT_PUBLISH",
  });
  assert.equal(r.version, "0.8.5");

  const other = store([status(["STAGED", "0.8.6"])]);
  await assert.rejects(
    publishStaged({ ...base, version: "0.8.5", fetchImpl: other.fetchImpl }),
    /staged version is 0\.8\.6, not 0\.8\.5/,
  );
  assert.equal(other.calls.length, 1, "nothing published");

  const review = store([status(["PENDING_REVIEW", "0.8.5"])]);
  await assert.rejects(
    publishStaged({ ...base, version: "0.8.5", fetchImpl: review.fetchImpl }),
    /nothing staged to publish: the latest submission is PENDING_REVIEW/,
  );
});
