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
    /release:\n\s+# [^\n]*\n\s+if: \$\{\{ !inputs\.republish_store && !inputs\.republish_firefox \}\}/,
  );
  const job = yml.slice(
    yml.indexOf("  republish-store:"),
    yml.indexOf("\n  firefox:\n"),
  );
  assert.match(job, /if: \$\{\{ inputs\.republish_store \}\}/);
  assert.match(job, /gh release download "v\$version" --pattern "\$zip"/);
  assert.match(job, /google-github-actions\/auth@/);
  assert.match(job, /publish-cws\.mjs --required/);
  assert.doesNotMatch(job, /git tag|git push|gh release create|npm run build/);
});

test("release.yml: Firefox goes to addons.mozilla.org in a job of its own, after the release, and fails loudly without its key", async () => {
  const { readFileSync } = await import("node:fs");
  const yml = readFileSync(".github/workflows/release.yml", "utf8");
  assert.match(yml, /republish_firefox:\n\s+description:[\s\S]*?type: boolean/);
  const job = yml.slice(
    yml.indexOf("\n  firefox:\n"),
    yml.indexOf("\n  pages:\n    needs"),
  );
  /* after the release, never holding it back; or on its own retry */
  assert.match(job, /needs: release/);
  assert.match(
    job,
    /\(needs\.release\.outputs\.released == 'true' &&\s+needs\.release\.outputs\.minor == 'true'\) \|\| inputs\.republish_firefox/,
  );
  assert.match(job, /permissions:\n\s+contents: read\n/);
  /* the zip the release attached, and the source at the release's tag */
  assert.match(job, /gh release download "v\$version" --pattern "\$zip"/);
  assert.match(job, /-firefox\.zip/);
  assert.match(
    job,
    /git archive --format=zip -o dist\/source\.zip "v\$version"/,
  );
  /* a missing key is an error, never a quiet skip */
  assert.match(
    job,
    /if \[ -z "\$\{AMO_JWT_ISSUER:-\}" \] \|\| \[ -z "\$\{AMO_JWT_SECRET:-\}" \]; then\n[\s\S]*?echo "::error::\$msg"\n\s+exit 1/,
  );
  /* a pinned web-ext, the listed channel, the source attached */
  assert.match(job, /npx -y web-ext@\d+\.\d+\.\d+ sign/);
  assert.match(job, /--channel listed/);
  assert.match(job, /--upload-source-code dist\/source\.zip/);
  /* secrets reach the command through env only, never in the script text */
  assert.doesNotMatch(job, /run: [^\n]*\$\{\{ secrets\./);
  assert.doesNotMatch(job, /git tag|git push|gh release create|npm run build/);
});

test("release.yml: only a minor (x.y.0) goes to the Chrome Web Store or addons.mozilla.org; a patch is a test build", async () => {
  const { readFileSync } = await import("node:fs");
  const yml = readFileSync(".github/workflows/release.yml", "utf8");
  const minorTest = '[[ "$version" =~ ^[0-9]+\\.[0-9]+\\.0$ ]]';
  const release = yml.slice(
    yml.indexOf("  release:"),
    yml.indexOf("  republish-store:"),
  );
  /* the gate decides it once, from the manifest's version */
  assert.ok(release.includes(minorTest));
  assert.match(release, /echo "minor=true" >> "\$GITHUB_OUTPUT"/);
  assert.match(release, /echo "minor=false" >> "\$GITHUB_OUTPUT"/);
  assert.match(release, /minor: \$\{\{ steps\.gate\.outputs\.minor \}\}/);
  /* both the Google sign-in and the store step wait for it */
  for (const step of [
    "Sign in to Google for the Chrome Web Store",
    "Publish to the Chrome Web Store",
  ]) {
    const at = release.indexOf(`- name: ${step}`);
    assert.ok(at > 0, step);
    assert.match(
      release.slice(at, at + 400),
      /steps\.gate\.outputs\.minor == 'true'/,
      step,
    );
  }
  /* the GitHub release itself is not gated: a patch still gets one */
  const gh = release.indexOf("- name: Publish the GitHub release");
  assert.doesNotMatch(release.slice(gh, gh + 200), /outputs\.minor == 'true'/);
  /* a retry by hand refuses a patch, for either store */
  const retry = yml.slice(
    yml.indexOf("  republish-store:"),
    yml.indexOf("\n  firefox:\n"),
  );
  assert.ok(retry.includes(minorTest));
  const firefox = yml.slice(
    yml.indexOf("\n  firefox:\n"),
    yml.indexOf("\n  pages:\n    needs"),
  );
  assert.ok(firefox.includes(minorTest));
});

test("release notes: a patch says it is not on the stores", () => {
  const run = (minor) =>
    spawnSync(process.execPath, ["scripts/release-notes.mjs", "0.39.1"], {
      env: {
        PATH: process.env.PATH,
        CWS_EXTENSION_ID: "abcdefghijklmnopabcdefghijklmnop",
        PUBLISHABLE: "true",
        MINOR: minor,
      },
      encoding: "utf8",
    });
  const patch = run("false");
  assert.equal(patch.status, 0, patch.stderr);
  assert.match(patch.stdout, /patches are \*\*not\*\* sent to the stores/);
  const minor = run("true");
  assert.equal(minor.status, 0, minor.stderr);
  assert.doesNotMatch(minor.stdout, /sent to the stores/);
});

test("CI runs on pull requests and the merge queue; the release tests a commit only if CI has not already passed it", async () => {
  const { readFileSync } = await import("node:fs");
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  assert.match(ci, /^on:\n {2}pull_request:\n {2}merge_group:\n/m);
  assert.doesNotMatch(ci, /^ {2}push:/m);
  const yml = readFileSync(".github/workflows/release.yml", "utf8");
  const job = yml.slice(
    yml.indexOf("  release:"),
    yml.indexOf("  republish-store:"),
  );
  /* it reads check runs, and needs nothing more to do so */
  assert.match(
    job,
    /permissions:\n(?:\s+#[^\n]*\n|\s+\w[\w-]*: \w+\n)*?\s+checks: read\n/,
  );
  /* the tests and the end-to-end run come after that question, and are
     skipped only when CI's check and e2e both passed on this commit */
  const asked = job.indexOf("Was this exact commit tested by CI?");
  assert.ok(asked > 0);
  for (const step of [
    "Validate the manifest and parse the sources",
    "Install Chromium",
    "Run the extension end to end",
  ]) {
    const at = job.indexOf(`- name: ${step}`);
    assert.ok(at > asked, step);
    assert.match(
      job.slice(at, at + 200),
      /if: steps\.gate\.outputs\.released == 'true' && steps\.tested\.outputs\.tested != 'true'/,
      step,
    );
  }
  assert.match(job, /if \[ "\$passed" = "check,e2e" \]; then/);
  /* and nothing is built or published before it */
  assert.ok(
    job.indexOf("- name: Build the package") >
      job.indexOf("- name: Run the extension end to end"),
  );
});
