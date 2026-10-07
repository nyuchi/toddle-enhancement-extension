#!/usr/bin/env node
/**
 *   node scripts/announce.mjs --kind staged --version 0.8.5 --repo owner/name
 *
 * Prints { "title": ..., "body": ... } for the issue and the email.
 */
import { announcement } from "./lib/announce.mjs";

function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i !== -1 ? process.argv[i + 1] : "";
}
process.stdout.write(
  JSON.stringify(
    announcement({
      kind: arg("--kind"),
      version: arg("--version"),
      repo: arg("--repo"),
    }),
  ) + "\n",
);
