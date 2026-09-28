# Releasing

**Merging to `main` is the release.** There is no separate publish step to
remember, and no release branch.

```
bump manifest.json  →  PR  →  CI checks  →  merge to main  →  release
```

## What a merge to main does

The [`Release`](.github/workflows/release.yml) workflow reads the version out of
`manifest.json` and then:

| Step                                                    | Always | Needs configuration      |
| ------------------------------------------------------- | ------ | ------------------------ |
| Validate manifest, parse sources                        | ✅     |                          |
| Skip if `v<version>` is already tagged                  | ✅     |                          |
| Build `dist/toddle-enhancement-extension-<version>.zip` | ✅     |                          |
| Tag `v<version>` and publish a GitHub release           | ✅     |                          |
| Sign a `.crx` and generate `update.xml`                 |        | `CRX_PRIVATE_KEY`        |
| Deploy the update host to GitHub Pages                  |        | `CRX_PRIVATE_KEY`        |
| Upload and publish to the Chrome Web Store              |        | the four `CWS_*` secrets |

Nothing is conditional on you remembering to do it. If the version is unchanged
from the last tag, the job logs "already tagged" and exits green — so a
docs-only merge is safe.

## Cutting a release

1. Bump `version` in `manifest.json`. Chrome versions are one to four
   dot-separated integers, each 0–65535 — no `-beta` suffixes.
2. Add a `## <version>` section to [CHANGELOG.md](CHANGELOG.md). The release
   body is read from it, so write it for the teacher who will read the release,
   not for the reviewer who read the diff.
3. Open a pull request. CI validates the manifest, parses both content scripts,
   builds the package, and **fails if you changed `manifest.json`, `src/` or
   `icons/` without bumping the version** — because a release cut from an
   unchanged version is silently skipped, and the change would never ship.
4. Download the `extension-pr-…` artifact from the CI run and load it unpacked
   against a real Toddle gradebook. The extension rides on Toddle's internal
   GraphQL API and on glide-data-grid's internals; nothing in CI can tell you
   whether it still works. **Check Present mode specifically** — it is a privacy
   control, and a silent failure there is the worst bug this repo can ship.
5. Merge.

## Which channel to use

The two channels produce **different extension IDs** and are separate
installations. Pick one per audience; do not ask a teacher to run both.

- **Chrome Web Store (unlisted)** — the right default for individual teachers.
  They install once and Chrome updates them silently thereafter. Review takes
  hours to days, so a merge is not live immediately.
- **Self-hosted + managed force-install** — the right default for a whole
  school or department. IT pushes it via the Google Admin console, nobody needs
  Developer mode, and there is no review queue. See
  [docs/enterprise-deploy.md](docs/enterprise-deploy.md).
- **Load unpacked** — fine for one machine and for testing. Chrome nags about
  developer extensions on every launch, and it does not auto-update.

## Configuring the Chrome Web Store channel

Create these as **repository secrets**:

| Secret              | Where it comes from                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------- |
| `CWS_EXTENSION_ID`  | the item id in the Web Store dashboard URL                                                  |
| `CWS_CLIENT_ID`     | a Google Cloud OAuth client, type **Desktop app**                                           |
| `CWS_CLIENT_SECRET` | that client's secret                                                                        |
| `CWS_REFRESH_TOKEN` | a refresh token for that client, scoped to `https://www.googleapis.com/auth/chromewebstore` |

Enable the **Chrome Web Store API** on the same Google Cloud project, and make
sure the account that authorised the refresh token is a publisher on the
listing. Optionally set the `CWS_PUBLISH_TARGET` repository **variable** to
`trustedTesters` to publish to testers instead of everyone.

The first upload must be done by hand in the dashboard — the API can update an
existing item but cannot create one, and the store needs the listing copy,
screenshots and a privacy justification before it will accept a submission. The
justification is short: the extension reads Toddle gradebook data in the page
the teacher already has open, sends it nowhere, and stores nothing but the
Present mode toggle.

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
npm test            # validate the manifest, parse both content scripts
npm run build       # → dist/toddle-enhancement-extension-<version>.zip
```

The build is deterministic — fixed entry order, fixed timestamps — so a local
build of a tagged commit should be byte-identical to the released zip. That is
the cheapest way to check that a release contains what the tag says it does.

To produce a signed package locally:

```sh
CRX_PRIVATE_KEY="$(cat toddle-enhancement-extension.pem)" \
  npm run build -- --base-url https://nyuchi.github.io/toddle-enhancement-extension
```

Nothing in `scripts/` has a dependency beyond Node itself — the ZIP writer and
the CRX3 signer are in `scripts/lib/`.
