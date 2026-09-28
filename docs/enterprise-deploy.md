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
- Nothing is sent anywhere. There is no server, no analytics, no telemetry, no
  remote code. The only thing it stores is whether Present mode is on.
- The CSV export is generated in the browser and saved by the browser, to
  wherever the teacher's downloads go.

## Present mode, and its honest limits

Present mode exists so a teacher can put a gradebook on a classroom projector
without showing thirty students each other's marks.

**What it does.** The student column is replaced before Chrome paints it — the
canvas is handed a cell the extension built, not a redacted copy of Toddle's, so
there is no field that might still hold a name. The extension's own table,
tooltips and CSV export use the same pseudonyms, and the roster is ordered by a
hash of the email rather than by surname, so the row order reveals nothing
either.

**What it does not do.** It is not a compliance control, and it should not be
described to staff as one:

- It hides the **student identity column**. It does not hide anything a teacher
  navigates to deliberately — an individual student's profile, a submission, a
  side panel opened by clicking a cell.
- Identity that Toddle renders outside the grid is blurred using Toddle's own CSS
  class names. Those are not a published interface and can change in any Toddle
  release, which would make the blur stop matching.
- If the extension cannot patch Toddle's grid at all, the toolbar says so in
  plain language. **Trust that warning.** It means the canvas is unredacted, and
  the table view is the safe option.

Tell teachers to arm it before sharing their screen, and to confirm the "Names
hidden" marker is showing in the toolbar — not to arm it and assume.
