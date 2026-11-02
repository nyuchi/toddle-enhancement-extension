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
Excel and CSV export, the student sidebar, primary teacher names and the Attendance
dashboard details need a licence.

- **An organisation licence is one key for the school's email domain.** Anyone
  signed in to Toddle with an address at that domain is covered.
- The match is **exact**. A key for `school.org` covers `teacher@school.org`,
  but not `teacher@staff.school.org`.
- A school with **several domains** has them all on the same key.
- The domain is checked against the account signed in to Toddle, not the Chrome
  profile.
- **IT sets the key; teachers never see it.** An organisation key is
  deployed by IT as a Chrome policy for the extension (below), and the
  extension reads it from managed storage (`chrome.storage.managed`, the
  `licenceKey` property of its managed-storage schema). It isn't sent to
  teachers. The extension refuses an organisation key pasted into its
  licence box, and removes one stored there by an earlier version (which
  means a school whose teachers pasted the key before this version needs to
  set the policy, or their teachers lose the licensed features on the
  update).
- **The key is checked as any key is.** On the teacher's own computer,
  against its signature, its expiry and the domain of the account signed in
  to Toddle, without contacting a server; and the daily revocation list
  covers it. A key set by policy wins over one a teacher typed.
- **Teachers see "Provided by your school".** The licence page and the
  welcome page show the plan, who the licence is for and when it ends, and
  never show the key or offer to replace or remove it.
- **An individual licence** is still a key the teacher pastes into the
  welcome page or the toolbar menu → **Enter a licence key**, and it follows
  their Chrome account to their other computers.

### Setting the key in the Google Admin console

1. Add the extension as above: **Devices → Chrome → Apps & extensions →
   Users & browsers**, the teachers' organisational unit.
2. Select **Toddle Enhancement Extension** (`ofliokikjmkkdkinbdnadbjjdmkjdjfi`)
   in the list.
3. In the panel on the right, find **Policy for extensions** and paste this
   JSON, with the school's key in place of `TEE1…`:

   ```json
   { "licenceKey": { "Value": "TEE1…" } }
   ```

4. **Save**. The policy reaches browsers within minutes to a few hours; Chrome
   also picks it up on restart, and **Reload policies** in `chrome://policy`
   fetches it now. Teachers need do nothing: an open licence page or Toddle
   tab picks the key up as it arrives.

### Setting the key on Windows and macOS without the Admin console

Chrome reads an extension's policy from a "3rdparty" policy for its ID.

- **Windows (registry, Group Policy Preferences or Intune).** Create the
  string value `licenceKey` (type `REG_SZ`), holding the key, under:

  ```
  HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\ofliokikjmkkdkinbdnadbjjdmkjdjfi\policy
  ```

- **macOS.** Use a configuration profile, through your MDM, for the preference
  domain `com.google.Chrome.extensions.ofliokikjmkkdkinbdnadbjjdmkjdjfi`:

  ```xml
  <key>licenceKey</key>
  <string>TEE1…</string>
  ```

### Checking the key arrived

On a teacher's machine, `chrome://policy` lists `licenceKey` under the
extension's ID, and the extension's licence page (toolbar menu → **Licence
details**) says **Licensed** and **Provided by your school**.

### Who can read the key

The extension never shows the key. But a policy isn't a secret store:
anyone using a managed browser can open `chrome://policy` and read it, and so
can anyone with access to the device's registry or profiles. That's
acceptable, because the key only works for the school's own email domains:
it unlocks nothing for an account anywhere else. If a key is passed around
anyway, ask us for a replacement and the old one can be revoked.

Licences, key reissues and questions go to
[support@nyuchi.com](mailto:support@nyuchi.com).

## Choosing modules for every teacher

Each of the extension's main features is a module that a teacher can switch
on or off in its toolbar menu. A school can decide some of them for everyone
instead, through the same extension policy as the licence key, with the
`modules` property. A module set there is on or off for every teacher, and
the menu shows it locked, **Set by your school**. A module not named stays
each teacher's own choice.

| Name                 | Module                                                                              |
| -------------------- | ----------------------------------------------------------------------------------- |
| `flagVisibility`     | Flag visibility: concealing student flags, and the flags switch in Toddle's top bar |
| `sidebar`            | Student sidebar                                                                     |
| `myClasses`          | My classes filter on the home page                                                  |
| `teacherNames`       | Primary teacher names                                                               |
| `gradebook`          | Gradebook tools (off turns off its export too)                                      |
| `gradebookExport`    | Gradebook tools: the Excel and CSV export                                           |
| `attendance`         | Attendance details (off turns off both tabs too)                                    |
| `attendanceStudents` | Attendance details: the Students tab                                                |
| `attendanceExcusals` | Attendance details: the Excusals tab                                                |

`true` switches a module on for everyone, `false` off. The extension itself
(its master switch) stays the teacher's: to take it away, remove the
extension for that organisational unit.

### In the Google Admin console

In the same **Policy for extensions** box as the licence key, for example to
keep the export off and the student sidebar on for every teacher:

```json
{
  "licenceKey": { "Value": "TEE1…" },
  "modules": {
    "Value": { "gradebookExport": false, "sidebar": true }
  }
}
```

### On Windows and macOS without the Admin console

- **Windows.** Under the extension's `…\3rdparty\extensions\ofliokikjmkkdkinbdnadbjjdmkjdjfi\policy`
  key (as for `licenceKey`), create a key `modules` and in it a `REG_DWORD`
  per module: `1` on, `0` off.
- **macOS.** In the same configuration profile:

  ```xml
  <key>modules</key>
  <dict>
    <key>gradebookExport</key>
    <false/>
    <key>sidebar</key>
    <true/>
  </dict>
  ```

On a teacher's machine, `chrome://policy` lists `modules` under the
extension's ID, and the toolbar menu shows those modules locked. A change to
the policy reaches open Toddle tabs as it arrives.

## What IT needs to know

**Permissions.** It has `storage`, to keep each teacher's switch settings and
licence key on their own machine (the key also in Chrome's synced storage). It has host access to
`https://web.toddleapp.com/*` only. It has no access to any other site.

**What it does on Toddle.** It reads gradebook data through Toddle's own API,
using the session the teacher is already signed in with. It never sees or
stores a password. It **writes nothing back to Toddle**. The Excel and CSV export is
generated in the browser and saved to the teacher's downloads.

**No Toddle data leaves the browser.** There's no analytics, no telemetry and
no remote code. The extension makes three outside connections:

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
   allowlist `licenses.nyuchi.com`** so revocations stay current.
3. **A claim link, when a teacher opens one** (0.12.0 and later). An
   individual licence's purchase email carries a one-time link instead of a
   key. When the teacher opens it and clicks **Add it to Chrome**, the
   licence page sends the link's token, and nothing else, in one `POST` to
   `https://licenses.nyuchi.com/v1/claims/redeem` and activates the key that
   comes back. A school licence never goes this way: IT sets it by policy. Versions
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
