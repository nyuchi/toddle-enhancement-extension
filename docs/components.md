# Components: one standard, two surfaces

How the extension's interface is built, so that a row, a button, a status
line or a loading state looks and behaves the same everywhere, and is
written once.

## The two surfaces

The extension draws in two places:

| Surface               | Where                                                                                | Looks like      | Tokens                                     |
| --------------------- | ------------------------------------------------------------------------------------ | --------------- | ------------------------------------------ |
| **Inside Toddle**     | shadow roots on Toddle's pages: the sidebar, gradebook toolbar, attendance lines     | Toddle          | `src/tokens/toddle.css` (Toddle's values)  |
| **The extension's own** | the toolbar menu, the settings page, the welcome page                              | Mzizi (Nyuchi)  | `src/tokens/mzizi-globals.css`             |

Both token files define **the same names** (Mzizi's semantic vocabulary):
colours (`--primary`, `--muted-foreground`, `--border-subtle`...), spacing
(`xxs` to `3xl`), type (`caption`, `small`, `body`, `h6` to `h4`) and radii.
Only the values differ. So a component is written once, with semantic
Tailwind classes (`bg-card`, `text-muted-foreground`, `gap-sm`, `p-md`,
`text-small`), and takes the look of whichever surface it is mounted on.

Rules, after Mzizi's N1 rule:

- Only the two token files define a value. A component names no colour, no
  pixel size outside the scale, and no raw palette class (`bg-red-500`).
- Toddle-only tokens (`--switch-on`, `--link`) are for the inside-Toddle
  surface. On the extension's own pages, use Mzizi's.
- Logical properties (`ps-`, `pe-`, `ms-`, `me-`) over physical ones where
  there is a choice.

## Layers

```
src/tokens/          N1: the two token files, the only place a value is set
src/components/ui/   N2: Mzizi's primitives, vendored from the registry
src/components/blocks/  the extension's clusters, composed from ui/
src/features/, src/pages/  what uses them
```

### `ui/`: Mzizi's primitives

Copied from Mzizi's registry, each with a header naming the registry commit
and the source's sha256. Not edited, except a change marked **LOCAL CHANGE**
with the reason (for example, Radix sets `data-state="checked"` where the
registry's classes expect Base UI's `data-checked`). A wrong primitive is
fixed upstream, then re-vendored.

In use: `badge`, `button`, `card`, `checkbox`, `collapsible`, `container`,
`empty`, `field`, `input`, `item`, `label`, `markdown-renderer`,
`native-select`, `separator`, `skeleton`, `spinner`, `switch`, `table`,
`textarea`.

Not used as published, and why:

- **`copy-button`** copies without checking for a person's click, and falls
  back to a textarea added to the page's own DOM. Inside Toddle both break
  the closed loop (`SECURITY.md`). `blocks/CopyAction` is used instead.
- **`tooltip`** portals into `document.body`, outside the shadow root, where
  it has no styles. Until it can take a container from the mount, the
  sidebar keeps its own tooltip (`data-tee-tip`).

Both are candidates to fix in Mzizi.

### `blocks/`: the clusters

Each cluster is a few primitives that always go together, with the
behaviour that goes with them (accessibility, a person's click, status
messages). Use a cluster rather than rebuilding it.

| Cluster          | Made of                              | For                                                                                           |
| ---------------- | ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `SettingRow`     | Item, Switch, Badge                  | One setting: name, what it does, the switch; a lock note when a school sets it                |
| `SettingsGroup`  | Field set, legend, description       | A category of settings with its heading and a line of explanation                             |
| `LoadState`      | Spinner, Empty, Button               | Loading, empty and could-not-load states, with Retry, in one shape everywhere                 |
| `StatusLine`     | a polite live region                 | What just happened ("Copied 3 email addresses"), said once to screen readers                  |
| `CopyAction`     | Button, `copyText`                   | Copy to the clipboard on a person's click only, and say whether it worked                     |
| `BulkEmailBar`   | Button (as a link), CopyAction, StatusLine | Email everyone in a list, or copy all their addresses: teachers, advisors, contacts, a class |

Planned next: `PersonRow` (Item, Avatar, MailLink, Phone, message button),
`Section` (heading with actions), `Expander` (Collapsible with its trigger
row), `Tooltip` once the portal question is settled.

## Accessibility floor

Every cluster meets these, and the tests hold them to it:

- A visible keyboard focus ring (the one rule in each surface's stylesheet).
- Every control has an accessible name; a switch or checkbox is labelled by
  its row's name and described by its description.
- State is said in words, not colour alone (a locked setting says who set
  it; a disabled action's tooltip says why).
- Status changes go through a polite live region, once.
- Hit regions are at least 24px on a desktop (Mzizi's floor). Inside Toddle
  the controls keep Toddle's 28px sizes.
- Text and controls meet WCAG 2.2 AA contrast on both surfaces, light and
  dark.

## Migration

1. Tokens aligned, primitives vendored, clusters built and tested.
2. The toolbar menu and welcome page move from `pages/shared/SwitchRow` to
   `SettingRow`; the sidebar's email groups to `BulkEmailBar`; its class
   lists to `LoadState`.
3. The settings page is rebuilt from the clusters, by category.
4. The sidebar's hand-written CSS (`sidebar.css`) is replaced cluster by
   cluster as each part is touched, never all at once.
