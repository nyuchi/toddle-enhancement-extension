# Firefox

The extension runs on Firefox (140 or newer, including Firefox ESR 140; Firefox for Android 142 or newer) from the same code. Every
build writes `dist/toddle-enhancement-extension-<version>-firefox.zip` beside
the Chrome zip, and every GitHub release attaches it.

## What differs from Chrome

The Firefox package is the same files with its own manifest
(`scripts/lib/firefox.mjs`, tested in `test/firefox.test.mjs`):

| Chrome                                   | Firefox                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| `background.service_worker`              | `background.scripts` (an event page; the same `build/background.js`)           |
| `options_page`                           | `options_ui`                                                                   |
| `storage.managed_schema` (school policy) | Firefox reads `policies.json` ("3rdparty" → the add-on's id)                   |
| Store's extension ID                     | `browser_specific_settings.gecko.id`: `toddle-enhancement@nyuchi.com`          |
| (none)                                   | `data_collection_permissions`: nothing required; feedback and reports optional |

Mozilla's linter (`npx web-ext lint`) reports no errors and four warnings,
all `UNSAFE_VAR_ASSIGNMENT` ("Unsafe assignment to innerHTML") in React's
own code, bundled into `build/content/toddle.js` and the pages' shared
chunk: React DOM's `<script>` creation trick and its
`dangerouslySetInnerHTML` handling. The extension's own code never sets
`innerHTML` and never uses `dangerouslySetInnerHTML`
(`test/security.test.mjs` holds it to that), so neither path runs with
anything from Toddle. Reviewers check these by hand; say so in the
submission notes. The manifest warnings about `data_collection_permissions`
are gone from 0.22.0: the minimum versions are the first that read it.

## Publishing on addons.mozilla.org (owner, once)

1. Sign in at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/)
   with the Nyuchi account and choose **Submit a New Add-on**, **On this site**.
2. Upload the release's `…-firefox.zip`.
3. Mozilla asks for source code because the package is built (Vite):
   upload a zip of the repository at the release's tag, and in the notes
   say "npm ci && npm run build; the add-on is dist/…-firefox.zip".
4. Listing: the same name, description, screenshots and privacy policy
   (learning.nyuchi.com/legal/privacy) as the Chrome Web Store.

Then, for every later release:

Create an API key at
[addons.mozilla.org/developers/addon/api/key](https://addons.mozilla.org/developers/addon/api/key/)
and add it to the repository's secrets as `AMO_JWT_ISSUER` (the JWT
issuer) and `AMO_JWT_SECRET` (the JWT secret).

From then on the release workflow's `firefox` job submits each version
itself, with its source, to the listed channel (`RELEASING.md`, "Firefox").
Until the secrets exist that job fails on each release, saying why; the
GitHub release and the Chrome Web Store are not held back. Retry a version
with **Run workflow**, **republish_firefox**.

## Schools on Firefox

Firefox's enterprise policies do the same as Chrome policy, in
`policies.json` (or Group Policy and the macOS profile with the same keys):
force-install the add-on and set which modules are on.

```json
{
  "policies": {
    "ExtensionSettings": {
      "toddle-enhancement@nyuchi.com": {
        "installation_mode": "force_installed",
        "install_url": "https://addons.mozilla.org/firefox/downloads/latest/toddle-enhancement-extension/latest.xpi"
      }
    },
    "3rdparty": {
      "Extensions": {
        "toddle-enhancement@nyuchi.com": {
          "modules": { "gradebookExport": false }
        }
      }
    }
  }
}
```

The `install_url` works once the add-on is listed; its last segment is the
listing's slug. `modules` is the only setting; `licenceKey` was removed in
0.22.0, when the extension became free, and a key left there does nothing.

## Not yet

- The end-to-end tests run in Chromium only.
