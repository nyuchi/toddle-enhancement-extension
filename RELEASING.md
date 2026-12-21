# Releasing

> **The `staging` branch is retired.** The repo is trunk-based: every pull request goes into `main`, and a merge there that bumps `manifest.json` is the release (`release.yml`). The staging patch flow and the back-merge below are historical; only a **minor** (x.y.0) is published to the Chrome Web Store and addons.mozilla.org. A **patch** (x.y.z) is a test build: it is tagged and gets a GitHub release to load unpacked, and neither store step runs for it, by merge or by hand (owner's rule, 21 Dec 2026). The rest of this document has not been rewritten for trunk yet.

Every change reaches teachers in two steps:

```
feature PR → staging → patch tag (an official GitHub release; not the store)
staging → main → minor release, published to the Chrome Web Store
```

- A **pull request into `staging`** adds its notes under `## Unreleased`
  in [CHANGELOG.md](CHANGELOG.md) and leaves the version alone.
- A **patch** (0.11.1, 0.11.2, …) is tagged from `staging` when a pull
  request merges (the **Staging release** workflow runs on every push to
  `staging`), built with the tag's version, and made an official GitHub
  release with the zip attached, to load unpacked. **Patches do not
  go to the Chrome Web Store**: a store review takes too long for the pace
  patches are cut at.
- A **minor** (0.12.0) is a pull request into `main` from a release branch
  made from `staging`. Merging it tags, builds and publishes it, to GitHub
  and to the Chrome Web Store. That is the release teachers get from the
  store.
- After each release, **`main` is merged back into `staging`**
  ([step 5 below](#releasing-a-minor)).

**Where it stands (October 2026).** `main` has 0.11.0. The owner ships
`staging` as 0.11.x patches on GitHub, and decides separately when 0.12.0
goes to `main` and the store.

Versioning and each workflow are below.

## The workflows

| Workflow                                                       | Runs                                | Does                                                                                                                                                                               |
| -------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`ci.yml`](.github/workflows/ci.yml)                           | Every pull request; the merge queue | `npm audit` of what ships, `npm test`, lint (warnings fail), the version guards, the build as `extension-pr-<n>`, the end-to-end run; on a pull request, the dependency review too |
| [`staging-version.yml`](.github/workflows/staging-version.yml) | Every push to `staging`; by hand    | Tags the patch, builds it, writes its notes, makes it an official GitHub release (not the store)                                                                                   |
| [`release.yml`](.github/workflows/release.yml)                 | Every push to `main`; by hand       | Tests again, then tags, releases and publishes the minor; or retries the store step only                                                                                           |

## What a merge to main does

The [`Release`](.github/workflows/release.yml) workflow reads the version out
of `manifest.json` and, for a new version, makes sure the commit passed
`npm test` and the end-to-end run: a merge through the queue already did, on
this exact commit (CI's `check` and `e2e`), so they are not run again;
anything else runs them first. Then:

| Step                                                    | Always | Needs configuration |
| ------------------------------------------------------- | ------ | ------------------- |
| Skip if `v<version>` is already released                | ✅     |                     |
| Check the version against the versioning policy         | ✅     |                     |
| Build `dist/toddle-enhancement-extension-<version>.zip` | ✅     |                     |
| Tag `v<version>` and publish a GitHub release           | ✅     |                     |
| Sign a `.crx` and generate `update.xml`                 |        | `CRX_PRIVATE_KEY`   |
| Deploy the update host to GitHub Pages                  |        | `CRX_PRIVATE_KEY`   |
| Upload and publish to the Chrome Web Store              |        | see below           |

If the version already has a GitHub release, the job logs "already
released" and exits green, so a docs-only merge is safe. Every version
released is fit for the store. (Up to 0.21, a build on the placeholder
licence key was released as a prerelease and never sent to the store; the
extension has no licence from 0.22.0, and that gate is gone.)

## Releasing a minor

1. Make a release branch from `staging` (`release/0.12.0`): `staging` takes
   pull requests only, so the version cannot be set on it directly. On the
   branch, set `version` in `manifest.json` (and in `package.json` and
   `package-lock.json`, to match) to the next minor above the highest tag
   (0.11.x → 0.12.0), and turn `## Unreleased` in `CHANGELOG.md` into
   `## 0.12.0`. Write the notes for the teacher who will read the
   release, not for the reviewer who read the diff. Chrome versions are one
   to four dot-separated integers; no `-beta` suffixes. Open a pull request
   from the branch into `main`.

   **Every release is security-reviewed, and says so.** Before opening the
   pull request, run a security review of everything the release changes:
   `/security-review` in Claude Code against the previous release tag
   (`git diff v0.15.0 v0.16.0`), or the method in
   [docs/security-review.md](docs/security-review.md). Fix anything it
   finds first. Then record it twice: a dated entry in
   `docs/security-review.md` saying what was checked and found, and a
   `### Security` section in the release's changelog notes, in plain words
   for teachers and schools: what the review found, and what changed for
   the safety of the data the extension touches (new permissions, new
   websites, new data leaving the browser, or "nothing new"). CI refuses a
   release whose notes have no `### Security` section.

2. CI runs the audit, tests, lint and end-to-end run, builds the package,
   and checks the version twice: into `main`, a change to anything that
   ships (`manifest.json`, `src/`, `icons/`, the build configuration and
   scripts, `package-lock.json`) needs a bump and a changelog section for
   that version (`scripts/check-version.mjs`), and the version must be the
   next minor above the highest tag (the org's `next-version` action).
3. Download the `extension-pr-…` artifact from the CI run and load it
   unpacked against a real Toddle. The extension rides on Toddle's internal
   GraphQL API and on glide-data-grid's internals; nothing in CI can tell
   you whether it still works. **Check the flag switch specifically**: it
   protects students on a shared screen, and a silent failure there is the
   worst bug this repository can ship.
4. Merge.
5. **Merge `main` back into `staging`.** The release pull request is
   squashed into `main`, so `main` gains a commit `staging` does not have,
   and the two keep an old merge base. Left alone, the next release pull
   request conflicts on every file the last one touched. That is where
   things are now: `main` has the squashed 0.9.0, 0.10.0 and 0.11.0
   (hotfix) releases and `staging` has none of them, so a pull request
   straight from `staging` into `main` conflicts. So, straight after each
   release, merge `main` back into `staging`:

   ```sh
   git fetch origin
   git switch -c chore/after-0.12.0 origin/staging
   git merge origin/main
   # staging takes main's released version (if staging has patch tags past
   # it, set the next patch instead: CI's release-version-check names it)
   git checkout origin/main -- manifest.json package.json package-lock.json
   ```

   In `CHANGELOG.md`, move the notes the release shipped out of
   `## Unreleased` and under its `## 0.12.0` heading, as on `main`, and add
   one note under `## Unreleased` saying `main` was merged back (CI asks
   every pull request into `staging` for one, and fails one that changes
   the version to anything but `main`'s). Open a pull request into `staging` and merge it **with a
   merge commit**: squashed or rebased, it leaves `main` out of `staging`'s
   history and the merge base where it was. Merging it releases a patch,
   as any merge into `staging` does.

   The first time, use `git merge -s ours origin/main`. No release has been
   merged back yet, so the merge base is from before 0.9.0 and a plain
   merge conflicts on nearly every file, and brings back files `staging`
   has since removed. `staging` already holds everything `main` has but the
   release commits' version and changelog headings, so `-s ours` keeps
   `staging`'s files, records `main` as merged, and leaves the changelog
   step above to do by hand.

   `-s ours` drops whatever `main` has that `staging` does not, so first
   check that every commit in `git log origin/staging..origin/main` is
   already on `staging` in some form. A hotfix made straight on `main` has
   to reach `staging` by its own pull request first. The 0.11.0 hotfix
   (#79) is a port of #78, which `staging` already has.

   **Not possible yet.** The organisation's `org-wide-main-protection`
   ruleset requires a linear history on `staging`, and this repository
   allows squash and rebase merges only, so no pull request into `staging`
   can land a merge commit. An owner has to allow merge commits into
   `staging` (the repository's **Allow merge commits** setting, and
   `staging` out of the ruleset's linear-history rule) first. Until then:
   make each release branch with `git merge -s ours origin/main` before
   the version bump, so its pull request into `main` does not conflict, and
   after the release open an ordinary pull request into `staging` that does
   the changelog step alone (as #62 did after 0.9.0).

## Versioning

From 2026-10-04 versions follow the org policy
([nyuchi/.github#80](https://github.com/nyuchi/.github/issues/80)):

The flow is **feature → `staging` → tag → `main`**:

1. **Feature → `staging`: no release.** A pull request into `staging` leaves
   `manifest.json` as it is and adds its notes under `## Unreleased` in
   `CHANGELOG.md`, docs included. CI fails a pull request into `staging` that
   bumps the version or adds no note (`scripts/check-version.mjs --staging`).
   Its build is on the pull request's CI run (artifact
   `extension-pr-<number>`), to load unpacked before merge.
2. **Each merge into `staging` is a patch, on GitHub.** Every push to
   `staging` (each merged pull request) runs **Staging release**
   (`staging-version.yml`); it can also be run by hand on `staging`, to
   retry or to release a major. It tags `staging` as the next patch,
   builds it with that version stamped in, attaches the zip to the tag's
   release, writes the notes from the Unreleased notes added since
   the previous tag, and makes it an **official GitHub release** (not a
   pre-release, and the latest; up to 0.21, a build on the placeholder
   licence key was made a pre-release). There can be as many patches as needed.
   Nothing is committed back to `staging` (its branch protection takes pull
   requests only), so the version lives in the tag and the build.
3. **Patches do not go to the Chrome Web Store.** A store review can take a
   day and a half, too slow for the pace patches are cut at. Test a patch
   by loading its zip unpacked (below).
4. **`staging` → `main`: a minor, published.** The release pull request
   sets the next **minor** above the highest tag (0.11.x → 0.12.0) in
   `manifest.json` and turns `## Unreleased` into `## 0.12.0`. Merging it to
   `main` tags, builds, uploads and publishes it to the Chrome Web Store
   (`release.yml`), where it goes through store review.
5. **Load any patch unpacked.** Download its `-unpacked.zip` from the
   Releases page (or the pull request's CI run), unzip it, open
   `chrome://extensions`, turn on **Developer mode**, choose **Load
   unpacked** and pick the unzipped folder. That zip's manifest carries the
   Chrome Web Store item's public key (`store/store-public-key.txt`) as `key`, so
   the unpacked copy has the store's extension ID,
   `ofliokikjmkkdkinbdnadbjjdmkjdjfi`, and Chrome treats it as the same
   extension (storage, school policy). The plain zip, without `key`, is the one uploaded to the store.
   `build.mjs` refuses a key that doesn't give that ID.
6. **The menu's version opens its release notes**: the GitHub release page
   for that version (`releases/tag/v<version>`).

- A **major** is only released by hand: run **Staging release** on
  `staging`, or **Release** on `main`, with `bump: major`. Each segment
  holds 0–999.
- On `main`, CI checks the bump on the pull request and again before
  tagging, and names the version it expects. Versions released before then
  are not renumbered.
- A **fix** to `main` between minors is the next **patch** (0.39.0 →
  0.39.1, owner, 18 December 2026): the version check on a pull request into
  `main` uses the org policy's `trunk` channel, which takes the next patch or
  the next minor above the highest tag. Until then a hotfix had to be numbered
  as the next minor, as 0.11.0 was.

## Which channel to use

The two channels produce **different extension IDs** and are separate
installations. Pick one per audience; do not ask a teacher to run both.

- **Chrome Web Store** — the channel for everyone. Teachers install it once and
  Chrome updates them silently. A school's IT force-installs the same listing
  through the Google Admin console; see
  [docs/enterprise-deploy.md](docs/enterprise-deploy.md). Review takes hours to
  days, so a merge is not live immediately.
- **Self-hosted** — not offered. The workflow still builds a signed `.crx` and
  update host if `CRX_PRIVATE_KEY` is set, but nothing depends on it.
- **Load unpacked** — fine for one machine and for testing. Chrome nags about
  developer extensions on every launch, and it does not auto-update.

## Configuring the Chrome Web Store channel

The release publishes with the **Chrome Web Store API v2** (v1.1 stops working
on 15 October 2026). It signs in as a **Google service account** using
GitHub's own identity token (Workload Identity Federation), so no key,
password or refresh token is stored in GitHub at all, and the token it gets
lasts an hour.

Until it is set up, the release still builds and tags; the store step logs
what is missing and skips.

### 1. Google Cloud (once, about ten minutes)

Open [Cloud Shell](https://shell.cloud.google.com) (gcloud is already signed
in there) and run, with your own project id:

```sh
PROJECT=your-project-id
REPO=nyuchi/toddle-enhancement-extension
gcloud config set project "$PROJECT"
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')

# the APIs: the Web Store itself, and the one that mints short-lived tokens
gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com

# the account the release acts as; it needs no project roles
gcloud iam service-accounts create cws-publisher --display-name="Chrome Web Store publisher"
SA="cws-publisher@$PROJECT.iam.gserviceaccount.com"

# trust GitHub's tokens, but only from this repo's main branch
gcloud iam workload-identity-pools create github --location=global --display-name=GitHub
gcloud iam workload-identity-pools providers create-oidc toddle-extension \
  --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository=='$REPO' && assertion.ref=='refs/heads/main'"

# let that repo act as the service account
gcloud iam service-accounts add-iam-policy-binding "$SA" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"

echo "GCP_WIF_PROVIDER = projects/$NUMBER/locations/global/workloadIdentityPools/github/providers/toddle-extension"
echo "CWS_SERVICE_ACCOUNT = $SA"
```

Keep the two lines it prints. Neither is a secret.

### 2. The Web Store Developer Dashboard (once)

Signed in as the account that owns the listing:

- **Account** → add the service account's email (`cws-publisher@…`) for API
  access. Only one service account can be added per publisher.
- Copy your **publisher id** from the same page.

### 3. GitHub repository variables (once)

Settings → Secrets and variables → Actions → **Variables** (not secrets; none
of these is secret):

| Variable              | Value                                                   |
| --------------------- | ------------------------------------------------------- |
| `GCP_WIF_PROVIDER`    | printed by step 1                                       |
| `CWS_SERVICE_ACCOUNT` | printed by step 1                                       |
| `CWS_PUBLISHER_ID`    | from the dashboard's Account page                       |
| `CWS_EXTENSION_ID`    | the item id, `ofliokikjmkkdkinbdnadbjjdmkjdjfi`         |
| `CWS_PUBLISH_TARGET`  | optional: `staged` to approve-then-wait, else `default` |

`staged` means a version that passes review waits for you to press Publish in
the dashboard; `default` goes live as soon as it is approved.

### Without a service account

The step also accepts an OAuth client (type Desktop app) and a refresh token
for the account that owns the listing, as the secrets `CWS_CLIENT_ID`,
`CWS_CLIENT_SECRET` and `CWS_REFRESH_TOKEN`. Prefer the service account: a
refresh token from a consent screen left in "Testing" expires after seven
days, and is a long-lived credential sitting in GitHub.

### What the step does

`scripts/publish-cws.mjs` (logic in `scripts/lib/cws.mjs`, tested in
`test/publish-cws.test.mjs` against a stub store): upload the zip, wait while
the store processes it, then submit it for review. Success means submitted,
not live: review takes from hours to a few days. Any rejection fails the
release job with the store's own message.

The first upload must be done by hand in the dashboard: the API updates an
existing item but cannot create one, and the store needs the listing copy,
screenshots and privacy answers before it accepts a submission.

### Retrying the store step

The release job does nothing for a version that already has a GitHub release,
so if the store refuses an upload (an earlier version still "in review", or a
passing error) merging again will not retry it. Instead:

Actions → **Release** → **Run workflow** on `main`, tick **republish_store**.

That run skips the tests, the build, the tag and the release. It downloads
`toddle-enhancement-extension-<version>.zip` from the existing `v<version>`
release (the version in `manifest.json` on `main`), signs in exactly as the
release does, and runs only the publish step. It fails, saying why, if:

- there is no `v<version>` release, or it has no zip of that name;
- the release is a prerelease (up to 0.21, a build on the placeholder
  licence key; never fit for the store);
- the store is not configured: `publish-cws.mjs --required` treats missing
  ids or sign-in as an error rather than a skip, so a retry cannot look as if
  it worked when it did nothing.

From the command line:

```sh
gh workflow run release.yml --ref main -f republish_store=true
```

## Firefox (addons.mozilla.org)

Every release also submits the Firefox zip to addons.mozilla.org, in the
`firefox` job, after the release: it downloads
`toddle-enhancement-extension-<version>-firefox.zip` from the `v<version>`
release, zips the source at that tag (Mozilla asks for it, as the package
is built), and runs `web-ext sign --channel listed` without waiting for
Mozilla's review. Its failure turns the run red but never holds back the
GitHub release or the Chrome Web Store.

It needs the add-on listed by hand once, and the repository secrets
`AMO_JWT_ISSUER` and `AMO_JWT_SECRET` (an API key from addons.mozilla.org):
see [docs/firefox.md](docs/firefox.md). Without them the job fails, saying
so, rather than skip. To retry for the version on `main`:

```sh
gh workflow run release.yml --ref main -f republish_firefox=true
```

## Configuring the self-hosted channel

Generate a key, keep it somewhere you will not lose it — **the extension ID is
derived from this key, and losing it means every managed install has to be
re-pushed under a new ID**:

```sh
openssl genrsa -out toddle-enhancement-extension.pem 2048
```

Add the whole PEM as the `CRX_PRIVATE_KEY` repository secret. Print the ID that
key will produce:

```sh
CRX_PRIVATE_KEY="$(cat toddle-enhancement-extension.pem)" \
  node -e 'import("./scripts/lib/crx.mjs").then(m => console.log(m.extensionId(process.env.CRX_PRIVATE_KEY)))'
```

Then turn on GitHub Pages for the repository (Settings → Pages → Source:
**GitHub Actions**). The update manifest is served from
`https://<owner>.github.io/<repo>/update.xml`; set the `CRX_BASE_URL` repository
variable if you serve it from somewhere else.

## Building locally

```sh
npm ci              # once: Vite+ builds src/
npm test            # build src/, check the manifest, run the node and vitest tests
npm run build       # → dist/toddle-enhancement-extension-<version>.zip
npm run build -- --version 0.8.5   # stamp a version into the packaged manifest only
```

The zip writer is deterministic (fixed entry order, fixed timestamps), and
the pages are built from the locked dependencies, so a local build of a
tagged commit, with `--version` set to the tag for a staging patch, should
match the released zip. If it does not, compare the files inside: that is
the cheapest way to check that a release contains what the tag says it does.

To produce a signed package locally:

```sh
CRX_PRIVATE_KEY="$(cat toddle-enhancement-extension.pem)" \
  npm run build -- --base-url https://nyuchi.github.io/toddle-enhancement-extension
```

Packaging needs only Node: the ZIP writer and the CRX3 signer are in
`scripts/lib/`. Building `src/` needs the dev dependencies from `npm ci`,
and gets no secret from the environment (`buildEnv` in
`scripts/lib/pages.mjs`). More in [docs/development.md](docs/development.md).
