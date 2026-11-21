# Firefox

The extension runs on Firefox (128 or newer) from the same code. Every
build writes `dist/toddle-enhancement-extension-<version>-firefox.zip` beside
the Chrome zip, and every GitHub release attaches it.

## What differs from Chrome

The Firefox package is the same files with its own manifest
(`scripts/lib/firefox.mjs`, tested in `test/firefox.test.mjs`):

| Chrome                                   | Firefox                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| `background.service_worker`              | `background.scripts` (an event page; the same `build/background.js`)           |
| `options_page`                           | `options_ui`                                                                   |
| `externally_connectable` (claim page)    | Not in Firefox. A teacher pastes the claim link into the licence page          |
| `storage.managed_schema` (school policy) | Firefox reads `policies.json` ("3rdparty" → the add-on's id)                   |
| Store's extension ID                     | `browser_specific_settings.gecko.id`: `toddle-enhancement@nyuchi.com`          |
| (none)                                   | `data_collection_permissions`: nothing required; feedback and reports optional |

Mozilla's linter (`npx web-ext lint`) reports no errors. Its warnings are
`innerHTML` inside the bundled React and its stylesheet injection, which
reviewers check by hand.

## Publishing on addons.mozilla.org (owner, once)

1. Sign in at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/)
   with the Nyuchi account and choose **Submit a New Add-on**, **On this site**.
2. Upload the release's `…-firefox.zip`.
3. Mozilla asks for source code because the package is built (Vite):
   upload a zip of the repository at the release's tag, and in the notes
   say "npm ci && npm run build; the add-on is dist/…-firefox.zip".
4. Listing: the same name, description, screenshots and privacy policy
   (learning.nyuchi.com/legal/privacy) as the Chrome Web Store.

Later releases can be uploaded by CI with `web-ext sign` once an AMO API
key and secret are added as repository secrets (`AMO_JWT_ISSUER`,
`AMO_JWT_SECRET`); not set up yet.

## Schools on Firefox

Firefox's enterprise policies set the same two things as Chrome policy, in
`policies.json` (or Group Policy and the macOS profile with the same keys):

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
          "licenceKey": "TEE1…",
          "modules": { "gradebookExport": false }
        }
      }
    }
  }
}
```

The `install_url` works once the add-on is listed; its last segment is the
listing's slug.

## Not yet

- The licence server's claim page hands a claim link straight to the
  extension on Chrome only. On Firefox, teachers paste the link into the
  licence page. A content script on the claim page could do the same on
  Firefox; that needs a change in the licence server too.
- The end-to-end tests run in Chromium only.
