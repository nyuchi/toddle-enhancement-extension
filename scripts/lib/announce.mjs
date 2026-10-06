/**
 * The scheduled staging check's notices, as an issue and an email say them:
 * a staged patch to test, or a patch the store rejected.
 */
export function announcement({ kind, version, repo }) {
  const release = `https://github.com/${repo}/releases/tag/v${version}`;
  if (kind === "staged")
    return {
      title: `Test staged release v${version}`,
      body: [
        `v${version} passed Chrome Web Store review and is staged: approved,`,
        "not yet published to teachers.",
        "",
        "**Test it.** Download the zip from the release, unzip it, open",
        "chrome://extensions, turn on Developer mode, choose Load unpacked,",
        `and pick the unzipped folder. Release and notes: ${release}`,
        "",
        "**Publish it** once testing passes: Actions → Publish staged release",
        `→ Run workflow, version \`${version}\`. This issue closes when it is`,
        "published.",
        "",
        "**Not good?** Cancel the submission in the Chrome Web Store developer",
        "dashboard and close this issue. The next patch goes out once the fix",
        "is on staging.",
        "",
        "No new patch goes to the store until this one is published or",
        "cancelled.",
      ].join("\n"),
    };
  if (kind === "rejected")
    return {
      title: `Store rejected v${version}`,
      body: [
        `The Chrome Web Store rejected v${version}. The reason is in the`,
        "developer dashboard, and in the email Google sent the publisher",
        "account.",
        "",
        "Fix it on staging, with its changelog note. The next patch goes out",
        `on the first scheduled check after 48 hours. Release: ${release}`,
      ].join("\n"),
    };
  throw new Error(`unknown announcement: ${kind}`);
}
