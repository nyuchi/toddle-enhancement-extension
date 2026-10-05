/**
 * The staging cadence: what the scheduled check (staging-cadence.yml) does on
 * each run, decided from where the Chrome Web Store item stands.
 *
 * A store review can take a day and a half, and the store holds one pending
 * version at a time, so patches cannot go out as fast as pull requests merge.
 * Instead, on a schedule:
 *
 *  - a patch that passed review (STAGED) is announced once: maintainers are
 *    asked to test it, and one of them publishes it (publish-staged.yml);
 *  - a patch the store REJECTED is announced once, so it is fixed;
 *  - a new patch goes out when work is lined up on staging, the last patch
 *    is at least `minHours` old, and the store is free: nothing in review,
 *    and nothing staged still waiting for testers. A staged patch is never
 *    replaced by a newer one: testers always test what would be published.
 *    A maintainer clears it by publishing it, or by cancelling it in the
 *    developer dashboard.
 *
 * Pure: the workflow gathers the facts, this decides.
 */

export const MIN_HOURS = 48;

/**
 * @param {object} f
 * @param {{state: string, version: string}} [f.submitted]  newest submission
 * @param {boolean} [f.configured]   the store can be read at all
 * @param {number|null} [f.lastTagAgeHours]  hours since the last patch tag
 * @param {boolean} [f.linedUp]      staging has commits and changelog notes
 *                                   since the last tag
 * @param {string[]} [f.announced]   versions already announced (issue titles)
 * @param {number} [f.minHours]
 * @returns {{ announce: null | { kind: "staged" | "rejected", version: string },
 *             release: boolean, reason: string }}
 */
export function decide({
  submitted = { state: "", version: "" },
  configured = true,
  lastTagAgeHours = null,
  linedUp = false,
  announced = [],
  minHours = MIN_HOURS,
}) {
  if (!configured)
    return {
      announce: null,
      release: false,
      reason:
        "the Chrome Web Store is not configured, so its review state is unknown: nothing to do",
    };

  const { state, version } = submitted;
  let announce = null;
  if (
    (state === "STAGED" || state === "REJECTED") &&
    version &&
    !announced.includes(version)
  )
    announce = {
      kind: state === "STAGED" ? "staged" : "rejected",
      version,
    };

  if (state === "PENDING_REVIEW")
    return {
      announce,
      release: false,
      reason: `v${version || "?"} is still in review`,
    };
  if (state === "STAGED")
    return {
      announce,
      release: false,
      reason: `v${version || "?"} is staged and waiting for testers: publish it, or cancel it in the dashboard, before the next patch`,
    };
  if (!linedUp)
    return {
      announce,
      release: false,
      reason: "nothing lined up on staging since the last patch",
    };
  if (lastTagAgeHours !== null && lastTagAgeHours < minHours)
    return {
      announce,
      release: false,
      reason: `the last patch is ${Math.floor(lastTagAgeHours)}h old; the next goes out after ${minHours}h`,
    };
  return {
    announce,
    release: true,
    reason: "work is lined up and the store is free: releasing the next patch",
  };
}
