/**
 * The page build runs third-party code; the release job's secrets (the CRX
 * signing key, store credentials, tokens) are in the environment of
 * scripts/build.mjs. scripts/lib/pages.mjs hands the build an allow-list
 * of variables only: no secret reaches Vite+, Tailwind or a plugin.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildEnv } from "../scripts/lib/pages.mjs";

test("the page build gets no secret from the environment", () => {
  const env = buildEnv({
    PATH: "/usr/bin",
    HOME: "/home/x",
    CRX_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----",
    CWS_CLIENT_SECRET: "s",
    GITHUB_TOKEN: "t",
    RESEND_API_KEY: "r",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "o",
    NODE_OPTIONS: "--require /tmp/evil.js",
  });
  assert.deepEqual(env, {
    NODE_ENV: "production",
    PATH: "/usr/bin",
    HOME: "/home/x",
  });
});
