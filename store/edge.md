# Microsoft Edge Add-ons, and Edge for Android

How to list the extension on Microsoft Edge Add-ons, and then ask for it
in Edge for Android's catalogue. Owner decision, 2 December 2026: apply.

Edge is Chromium: the same Chrome package runs in it unchanged
(`toddle-enhancement-extension-<version>.zip` from the GitHub release, the
one uploaded to the Chrome Web Store).

## Why

- **Desktop Edge**: a teacher on a school's Windows machine can install it
  from Microsoft's own store, and a school can force-install it from the
  Edge policies (`ExtensionInstallForcelist`), as it can in Chrome.
- **Android**: Chrome on Android runs no extensions. Edge on Android does,
  but only from a short list Microsoft picks by hand. There is no form for
  it: the extension has to be on Edge Add-ons first, then Microsoft is
  asked (below).

## 1. Register (owner, once)

1. Go to Partner Center: <https://partner.microsoft.com/dashboard/microsoftedge/public/login>.
2. Sign in with the Microsoft account that will own the listing (use a
   shared Nyuchi account, not a personal one, so the listing outlives any
   one person), and fill in the **Edge Developer Account Registration**
   form as an organisation: Nyuchi Africa (Pvt) Ltd, publisher name
   **Nyuchi Learning**, contact `support@nyuchi.com`.
3. Registration is free.

## 2. Submit (owner, in Partner Center)

**Create new extension**, then:

| Step                                                             | What to enter                                                                                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Package                                                          | `toddle-enhancement-extension-<version>.zip` from the latest GitHub release (the Chrome package).                                    |
| Availability                                                     | Public; all markets.                                                                                                                 |
| Category                                                         | Productivity.                                                                                                                        |
| Website                                                          | `https://learning.nyuchi.com/toddle-enhancement-extension`                                                                           |
| Support contact                                                  | `support@nyuchi.com`                                                                                                                 |
| Mature content                                                   | No.                                                                                                                                  |
| Single purpose, permission justifications, remote code, data use | Copy the **Privacy tab answers** in `store/listing.md`: they are the same for Edge (one host permission, `storage`, no remote code). |
| Privacy policy URL                                               | `https://learning.nyuchi.com/legal/privacy`                                                                                          |
| Name                                                             | Toddle Enhancement Extension                                                                                                         |
| Description                                                      | The detailed description in `store/listing.md`.                                                                                      |
| Logo                                                             | `store/edge-logo-300.png` (300×300, drawn by `scripts/make-icons.py`: the toolbar icon).                                             |
| Screenshots                                                      | The same screenshots as the Chrome listing (1280×800).                                                                               |
| Search terms                                                     | Toddle, gradebook, rubric, student sidebar, attendance, teachers                                                                     |

**Notes for certification** (paste as is):

```
The extension works only on web.toddleapp.com, a school learning platform
that needs a teacher account, so it cannot be tested without one. Every
feature can be seen without one in the end-to-end tests in the public
source repository, which run the extension against a stand-in Toddle page:
https://github.com/nyuchi/toddle-enhancement-extension (npm run e2e). The
extension is free and open source (Apache-2.0). It reads Toddle through a
fixed list of read-only queries with the teacher's own session, writes
nothing to Toddle, and sends nothing from Toddle anywhere. The same package
is published on the Chrome Web Store and on Firefox Add-ons.
```

Review takes up to seven business days.

## 3. Ask for Edge for Android (owner, once listed)

Microsoft publishes no process for the Android list; developers who asked
on Microsoft Q&A had no answer. Ask the Edge extensions team directly,
from the Partner Center account, through **Contact the Microsoft Edge
extensions team** (<https://learn.microsoft.com/en-us/microsoft-edge/extensions/contact>)
or the **Extensions New Support Request** form
(<https://support.microsoft.com/supportrequestform/e7a381be-9c9a-fafb-ed76-262bc93fd9e4>).

The request, ready to send (put the Edge Add-ons link in once it is live):

```
Subject: Request to list "Toddle Enhancement Extension" in Edge for Android

Hello Microsoft Edge extensions team,

We publish the Toddle Enhancement Extension on Microsoft Edge Add-ons:
<EDGE ADD-ONS LINK>

It is a free, open-source (Apache-2.0) extension for teachers who use
Toddle, a school learning platform (web.toddleapp.com). It adds a student
sidebar (details, family contacts, timetable, teachers), class lists,
gradebook columns and export, and concealing student flags before a screen
is shown to a class.

Many teachers use Toddle on Android tablets and phones, where Chrome runs
no extensions. We would like it to be available in Edge for Android.

What may help your review:
- One host permission (https://web.toddleapp.com/*) and "storage"; no
  remote code, no analytics, nothing sent from Toddle anywhere.
- The panel already fits a narrow screen (it is never wider than the
  window) and every control meets a 24px desktop hit area; we will test
  and adjust it on Edge for Android on your guidance.
- Firefox Add-ons already lists the same extension for Firefox for Android.
- Source and tests: https://github.com/nyuchi/toddle-enhancement-extension

Is there anything else you need from us for it to be considered?

Thank you,
Nyuchi Learning (Nyuchi Africa)
support@nyuchi.com
```

## 4. After the first listing (the repository)

Once the listing exists, releases can reach Edge on their own, as they
reach Chrome and Firefox: Partner Center's **Publish API** gives a client
id and an API key, and the extension's product id is on its Partner Center
page. Add them as repository secrets (`EDGE_CLIENT_ID`, `EDGE_API_KEY`,
`EDGE_PRODUCT_ID`) and the release workflow gets an Edge job like the
Firefox one. The first submission has to be by hand.

Schools force-installing it in Edge use the **Edge** extension id, which
Partner Center gives at submission: add it to `docs/enterprise-deploy.md`
then.
