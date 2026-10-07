# Deploying across a school

This guide is for school IT. It puts the extension on every teacher's Chrome
from the Chrome Web Store, with nothing for teachers to install and no Developer
mode. Chrome keeps it up to date.

|                |                                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Extension ID   | `ofliokikjmkkdkinbdnadbjjdmkjdjfi`                                                                                                             |
| Store listing  | [chromewebstore.google.com/detail/ofliokikjmkkdkinbdnadbjjdmkjdjfi](https://chromewebstore.google.com/detail/ofliokikjmkkdkinbdnadbjjdmkjdjfi) |
| Update URL     | `https://clients2.google.com/service/update2/crx` (the Chrome Web Store's own)                                                                 |
| Privacy policy | [learning.nyuchi.com/legal/privacy](https://learning.nyuchi.com/legal/privacy)                                                                 |

## Google Admin console

You need admin access to the school's Google Workspace or Chrome Enterprise
domain.

1. Go to **Devices → Chrome → Apps & extensions → Users & browsers**.
2. Pick the **organisational unit** the teachers are in. Don't apply it at the
   root unless you mean students too. The extension reads gradebook data, and a
   student account has no use for it.
3. Click **＋ → Add Chrome app or extension by ID**. Enter
   `ofliokikjmkkdkinbdnadbjjdmkjdjfi`, leave the source as **From the Chrome Web
   Store**, and click **Save**.
4. Set the **installation policy**:
   - **Force install**: installs on its own, and teachers can't remove it.
     Choose this for a rollout that IT owns.
   - **Allow install**: teachers add it from the store themselves. Choose this
     when using it is up to each teacher, or when your policy blocks
     extensions that aren't allowed.
5. Optionally, turn on **Pin to browser toolbar**. The toolbar icon opens the
   extension's menu: its switches, the licence, help and feedback.
6. **Save**. The policy reaches browsers within minutes to a few hours. Chrome
   also picks it up on restart.

A "Users & browsers" policy applies to teachers signed in to Chrome with their
school account, or to browsers enrolled in Chrome Enterprise Core.

**Updates come from the store automatically.** IT has nothing to do when a new
version ships, and teachers have nothing to click.

**First run.** On each teacher's first install, the extension opens one welcome
tab. That tab explains the features and has the licence box. It doesn't open
again on updates.

### Checking it worked

On a teacher's machine:

- `chrome://extensions` lists **Toddle Enhancement Extension** with
  **Installed by enterprise policy**.
- `chrome://policy` lists `ofliokikjmkkdkinbdnadbjjdmkjdjfi` among the
  extension policies, under `ExtensionInstallForcelist` for Force install.
  **Reload policies** fetches the policy now if it isn't there yet.

## Windows and macOS without the Admin console

The same policy can be set directly. Use the store update URL. Each entry is the
ID and the URL, separated by a semicolon:

```
ofliokikjmkkdkinbdnadbjjdmkjdjfi;https://clients2.google.com/service/update2/crx
```

- **Windows, Group Policy.** Install the Google Chrome ADMX templates. Then go to
  Computer Configuration → Administrative Templates → Google → Google Chrome →
  Extensions → **Configure the list of force-installed apps and extensions**.
  Enable it and add the line above. That writes the registry value
  `HKLM\Software\Policies\Google\Chrome\ExtensionInstallForcelist` (name `1`,
  type `REG_SZ`).
- **Windows, Intune.** Use a Settings catalog profile with **Google Chrome →
  Extensions → Configure the list of force-installed apps and extensions**, and
  the same line.
- **macOS.** Use a configuration profile, through your MDM, for the preference
  domain `com.google.Chrome`:

  ```xml
  <key>ExtensionInstallForcelist</key>
  <array>
    <string>ofliokikjmkkdkinbdnadbjjdmkjdjfi;https://clients2.google.com/service/update2/crx</string>
  </array>
  ```

To allow the extension without forcing it, add the bare ID to
`ExtensionInstallAllowlist` instead.

## Licences for a school

Concealing student flags and the **My classes** filter are free. Gradebook columns,
CSV export, the student sidebar, primary teacher names and the Attendance
dashboard details need a licence.

- **An organisation licence is one key for the school's email domain.** Anyone
  signed in to Toddle with an address at that domain is covered.
- The match is **exact**. A key for `school.org` covers `teacher@school.org`,
  but not `teacher@staff.school.org`.
- A school with **several domains** has them all on the same key.
- The domain is checked against the account signed in to Toddle, not the Chrome
  profile.
- **Staff enter the key themselves.** They paste it into the welcome page, or
  open the toolbar menu → **Enter a licence key**. The key is checked on the
  teacher's own computer, against a signature, without contacting a server.
  It is also kept in Chrome's synced storage, so it follows the teacher's
  Chrome account to their other computers. Where Chrome sync is off by
  policy, it is entered once per computer.
- **The key isn't pushed by policy.** The extension doesn't read
  managed storage (`chrome.storage.managed`) and has no managed-storage schema,
  so the Admin console can't set the key for teachers. Send staff the key with
  a short note on where to paste it.

Licences, key reissues and questions go to
[support@nyuchi.com](mailto:support@nyuchi.com).

## What IT needs to know

**Permissions.** It has `storage`, to keep each teacher's switch settings and
licence key on their own machine (the key also in Chrome's synced storage). It has host access to
`https://web.toddleapp.com/*` only. It has no access to any other site.

**What it does on Toddle.** It reads gradebook data through Toddle's own API,
using the session the teacher is already signed in with. It never sees or
stores a password. It **writes nothing back to Toddle**. The CSV export is
generated in the browser and saved to the teacher's downloads.

**No Toddle data leaves the browser.** There's no analytics, no telemetry and
no remote code. The extension makes two outside connections:

1. **The feedback form, opt-in.** "Send feedback" in the toolbar menu sends
   only what the teacher types (topic, message, and an email if they give one)
   plus the extension's version. It goes to Nyuchi's feedback form, which
   Formspree processes, and nothing is sent until they press Send.
2. **The licence revocation list.** Once a day, and only while a licence key is
   stored, the extension sends a plain `GET` to
   `https://licenses.nyuchi.com/v1/revocations`. The request carries no key,
   email, cookies or query string. It fetches a signed list of revoked keys
   (as hashes) and checks it locally. If the request is blocked, licences keep
   working on the last result. **If your network filters outbound traffic,
   allowlist `licenses.nyuchi.com`** so revocations stay current. Versions
   before this change ask `licences.nyuchi.dev`, which still answers; allow
   both until every device is updated.

**Data processing.** A data processing agreement (DPA) is available on request
from [privacy@nyuchi.com](mailto:privacy@nyuchi.com). See the privacy policy at
[learning.nyuchi.com/legal/privacy](https://learning.nyuchi.com/legal/privacy).
For support, email [support@nyuchi.com](mailto:support@nyuchi.com).

## The flag switch, and its honest limits

The flag switch lets a teacher put a gradebook on a classroom projector, or
share their screen, without a student's flag being what thirty people read.

**What it does.** Toddle marks students with flags. Flags are shown, as Toddle
shows them, until a teacher switches off **Show student flags** (in the Toddle
header, or the extension's menu). Then every flag is concealed across the
product, as a faint grey smudge with no colour and nothing readable:

- the gradebook grid;
- the Standards and Learning goals tabs;
- Attendance and the attendance dashboard;
- the class portfolio and All submissions;
- the grading view;
- global search;
- the student profile header.

The gradebook body is a canvas, so CSS can't cover a flag there. Instead, the
extension removes the flag from the cell before the browser paints it. Nothing
on the page brings a concealed flag back (no hover, no click); the one way to
see a student's flags is **Show flags** in the student sidebar, for the student
open in it, until the sidebar closes or moves on. The setting stays on across
navigation and browser sessions, and the extension never shows a flag Toddle
would not show that teacher.

**What it doesn't do.** It isn't a compliance control, and staff shouldn't be
told it is one:

- It conceals **flags**, not names. Students stay identifiable to the teacher on
  purpose, since a gradebook of anonymous rows is no use to anyone.
- It doesn't conceal anything a teacher opens on purpose: an individual
  student's profile, a submission, the student sidebar's Show flags, or a
  panel opened by clicking a cell.
- It works by changing what Toddle draws, so it depends on Toddle's own markup.
  A Toddle release can change that markup, and a surface that used to be
  covered may then show flags again.

Tell teachers to switch flags off before sharing their screen, and to check the
header icon shows the flag with a slash. Switching it once and assuming it's
still off isn't enough.

## Self-hosted (not offered)

An earlier version of this guide described a self-hosted, signed `.crx` with its
own update URL. That route isn't offered or supported any more. Use the Chrome
Web Store listing above. The release workflow can still build a signed `.crx`
if a signing key is ever configured. Nothing depends on it, and it would carry a
different extension ID from the store copy.
