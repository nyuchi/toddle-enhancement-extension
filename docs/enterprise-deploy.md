# Deploying to a school

This is the route for putting the extension on every teacher's Chrome without
asking any of them to turn on Developer mode. It needs someone with Google Admin
console access for the school's Workspace domain.

## What you need first

- `CRX_PRIVATE_KEY` configured in the repository, and at least one release cut
  since (see [RELEASING.md](../RELEASING.md)).
- The extension ID that key produces. The release job prints it, and the update
  host's index page shows it.
- The update URL: `https://<owner>.github.io/<repo>/update.xml`.

## Google Admin console

1. **Devices → Chrome → Apps & extensions → Users & browsers**.
2. Choose the organisational unit the teachers are in. Do _not_ apply this at the
   root unless you mean students too — this extension reads gradebook data, and
   there is no reason for a student account to have it.
3. **＋ → Add Chrome app or extension by URL**.
4. Enter the extension ID and the update URL.
5. Set the installation policy:
   - **Force install** — appears automatically, cannot be removed. Right for a
     department-wide rollout that IT owns.
   - **Allow install** — teachers opt in. Right when you want adoption to be a
     choice.
6. Leave **Pin to browser toolbar** off. The extension has no popup; its UI is a
   toolbar inside the gradebook page itself, so a pinned icon does nothing.

Chrome polls the update URL every few hours, and on browser start. A merge to
`main` that bumps the version therefore reaches managed installs within a few
hours with no action from IT and nothing for teachers to click.

## Verifying a rollout

On a managed machine, `chrome://extensions` should show the extension with the
expected version and **Installed by enterprise policy**. `chrome://policy`
should list the extension ID under `ExtensionInstallForcelist`. If the version is
stale, `chrome://extensions` → **Update** forces an immediate poll.

## What the extension can see, and what it does with it

Worth being able to answer precisely, because someone will ask.

- It runs **only** on `https://web.toddleapp.com/*`. It has no access to any
  other site.
- It reads gradebook data through Toddle's own GraphQL API, reusing the session
  the teacher is already signed in with. It never sees or stores a password, and
  the auth token stays in the page's own world — the extension's UI code cannot
  read it.
- It **writes nothing back to Toddle.** Every query is a read.
- Nothing from Toddle is sent anywhere. There is no analytics, no
  telemetry, no remote code. Two connections leave the browser. The first is
  a teacher's choice: the "Send feedback" form in the toolbar menu sends what
  they typed (topic, message, an email only if they give one) and the
  extension's version to Nyuchi's feedback form, processed by Formspree, only
  when they press Send. The second, since 0.8.2, is a daily check for
  cancelled licence keys, made only while a key is stored: a plain GET of
  Nyuchi's signed list at `https://licences.nyuchi.dev/v1/revocations`, which
  carries no key and no data. The licence key itself is checked on the
  machine and never leaves it.
- It stores the teacher's switch settings and licence key, if any, on their
  own machine. One background script opens a welcome page on first install
  and does nothing else.
- The CSV export is generated in the browser and saved by the browser, to
  wherever the teacher's downloads go.

## The flag switch, and its honest limits

The flag switch exists so a teacher can put a gradebook on a classroom
projector, or share their screen, without a student's flag being the thing
thirty people read.

**What it does.** Toddle marks students with flags. One switch in the Toddle
header hides them across the product: the gradebook grid, the Standards and
Learning goals tabs, Attendance and the attendance dashboard, the class
portfolio, All submissions, the grading view, global search, and the student
profile header. The gradebook body is a canvas, so a flag there cannot be
hidden with CSS — the extension empties it out of the cell before the browser
paints it. The setting persists across navigation and browser sessions.

**What it does not do.** It is not a compliance control, and should not be
described to staff as one:

- It hides **flags**, not names. Students remain identifiable to the teacher,
  deliberately — a gradebook of anonymous rows is no use to anyone.
- It does not hide anything a teacher navigates to on purpose: an individual
  student's profile, a submission, a panel opened by clicking a cell.
- It works by changing what Toddle draws, which means it depends on Toddle's
  own markup. A Toddle release can change that, and then a surface that used to
  be covered may not be.

Tell teachers to arm it before sharing their screen and to confirm the switch
reads as on — not to arm it once and assume.
