# Releasing

Every change reaches teachers in two steps:

```
feature PR → staging → patch tag (GitHub release, staged in the store) → tested → published
staging → main → minor release, published
```

- A **pull request into `staging`** adds its notes under `## Unreleased`
  in [CHANGELOG.md](CHANGELOG.md) and leaves the version alone.
- A **patch** (0.8.4, 0.8.5, …) is tagged from `staging` on a schedule,
  built with the tag's version, made an official GitHub release, and
  uploaded to the Chrome Web Store as **staged**: reviewed, then held. A
  maintainer tests it and publishes it.
- A **minor** (0.9.0) is a pull request from `staging` into `main`. Merging
  it tags, builds and publishes it.

Versioning, the schedule and each workflow are below.

## The workflows

| Workflow                                                       | Runs                                         | Does                                                                                                     |
| -------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [`ci.yml`](.github/workflows/ci.yml)                           | Every pull request; pushes off `main`        | `npm test`, lint (warnings fail), the version guard, the build as `extension-pr-<n>`, the end-to-end run |
| [`staging-cadence.yml`](.github/workflows/staging-cadence.yml) | Every six hours, from `main`; by hand        | Reads the store; starts the next patch when it may; opens the "Test staged release" or rejection issue   |
| [`staging-version.yml`](.github/workflows/staging-version.yml) | From the cadence check; by hand on `staging` | Tags the patch, builds it, writes its notes, makes it an official release, uploads it staged             |
| [`publish-staged.yml`](.github/workflows/publish-staged.yml)   | By hand, with the tested version             | Publishes that staged version in the store and closes its test issue                                     |
| [`release.yml`](.github/workflows/release.yml)                 | Every push to `main`; by hand                | Tests again, then tags, releases and publishes the minor; or retries the store step only                 |

## What a merge to main does

The [`Release`](.github/workflows/release.yml) workflow runs `npm test` and
the end-to-end run, reads the version out of `manifest.json`, and then:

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
released" and exits green, so a docs-only merge is safe. A build on the
placeholder licence key is released as a prerelease and never sent to the
store.

## Releasing a minor

1. Open a pull request from `staging` into `main`. In it, set `version` in
   `manifest.json` to the next minor above the highest tag (0.8.x → 0.9.0),
   and turn `## Unreleased` in `CHANGELOG.md` into `## 0.9.0`. Write the
   notes for the teacher who will read the release, not for the reviewer
   who read the diff. Chrome versions are one to four dot-separated
   integers; no `-beta` suffixes.
2. CI runs the tests, lint and end-to-end run, builds the package, and
   checks the version: into `main`, a change to `manifest.json`, `src/` or
   `icons/` needs a bump and a changelog section for that version.
3. Download the `extension-pr-…` artifact from the CI run and load it
   unpacked against a real Toddle. The extension rides on Toddle's internal
   GraphQL API and on glide-data-grid's internals; nothing in CI can tell
   you whether it still works. **Check the flag switch specifically**: it
   protects students on a shared screen, and a silent failure there is the
   worst bug this repository can ship.
4. Publish or cancel any staged patch first: the store holds one pending
   version at a time.
5. Merge.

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
2. **A patch goes to the store on a schedule, staged.** A store review can
   take a day and a half and the store holds one pending version at a time,
   so patches are paced by **Staging cadence** (`staging-cadence.yml`),
   which runs every six hours and reads where the store item stands:
   - the next patch goes out when work is lined up on `staging` (commits and
     Unreleased notes since the last tag), the last patch is at least **48
     hours** old, and the store is free: nothing in review, and nothing
     staged still waiting for testers;
   - going out means **Staging release** (`staging-version.yml`): tag
     `staging` as the next patch, build it with that version stamped in,
     attach the zip to the tag's release, write the notes from the
     Unreleased notes added since the previous tag, make it an **official
     GitHub release** (not a pre-release, and the latest), and upload it to
     the store as **staged**: reviewed, then held, not published to
     teachers;
   - when the store approves it (`STAGED`), maintainers get a **"Test staged
     release vX"** issue and an email: load it unpacked and test it;
   - if the store rejects it, they get a "Store rejected vX" issue and email.

   A staged patch is never replaced by a newer one: testers test what would
   be published, and no new patch goes out until it is published or
   cancelled in the developer dashboard. A maintainer can also run Staging
   release by hand, on `staging`. Nothing is committed back to `staging`
   (its branch protection takes pull requests only), so the version lives in
   the tag and the build.

3. **A maintainer publishes the tested patch.** Actions → **Publish staged
   release** → Run workflow, with the version tested. It publishes only if
   that exact version is the staged one, without a second review, and
   closes the test issue. Its GitHub release was already official from the
   moment it was tagged: every patch (0.8.4, 0.8.5, …) is a release in its
   own right, even while the store holds it.
4. **`staging` → `main`: a minor, published.** The release pull request
   sets the next **minor** above the highest tag (0.8.x → 0.9.0) in
   `manifest.json` and turns `## Unreleased` into `## 0.9.0`. Merging it to
   `main` tags, builds, uploads and publishes it to the Chrome Web Store
   (`release.yml`). It is a new upload, so it goes through store review
   again: publish or cancel any staged patch before merging.
5. **Load any patch unpacked.** Download its zip from the Releases page (or
   the pull request's CI run), unzip it, open `chrome://extensions`, turn on
   **Developer mode**, choose **Load unpacked** and pick the unzipped
   folder.
6. **The menu's version opens its release notes**: the GitHub release page
   for that version (`releases/tag/v<version>`).

**Setting it up.** The schedule only runs from `main`, so it starts once
these workflows reach `main`. Email goes through Resend: add the
`RESEND_API_KEY` secret and the `RELEASE_EMAIL_FROM` (a sender on a domain
verified in Resend) and `RELEASE_EMAIL_TO` (comma-separated) variables.
Without them the issue is the notice, and GitHub emails everyone watching
the repository. The store calls use the same sign-in as the release.

The store holds one pending version at a time. If a staged patch is still
in review, or staged, when `main` uploads the minor, the store may refuse
the upload; cancel the staged one in the developer dashboard, then use
**Retrying the store step** below.

- A **major** is only released by hand: run the Release workflow with
  `bump: major`. Each segment holds 0–999.
- On `main`, CI checks the bump on the pull request and again before
  tagging, and names the version it expects. Versions released before then
  are not renumbered.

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
- the release is a prerelease (built on the placeholder licence key, so never
  fit for the store);
- the store is not configured: `publish-cws.mjs --required` treats missing
  ids or sign-in as an error rather than a skip, so a retry cannot look as if
  it worked when it did nothing.

From the command line:

```sh
gh workflow run release.yml --ref main -f republish_store=true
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
npm ci              # once: Vite+ builds app/
npm test            # build app/, check the manifest, run the node and vitest tests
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
`scripts/lib/`. Building `app/` needs the dev dependencies from `npm ci`,
and gets no secret from the environment (`buildEnv` in
`scripts/lib/pages.mjs`). More in [docs/development.md](docs/development.md).
