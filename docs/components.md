# Components: one standard, two surfaces

How the extension's interface is built, so that a row, a button, a status
line or a loading state looks and behaves the same everywhere, and is
written once.

## The two surfaces, one look

The extension draws in two places, and both wear **Mzizi**, with the Nyuchi
Learning brand (`data-brand="learning"`). Owner decision, 2 December 2026:
Mzizi's tokens and floor over Toddle's.

| Surface                 | Where                                                                            | Stylesheet                                                   |
| ----------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Inside Toddle**       | shadow roots on Toddle's pages: the sidebar, gradebook toolbar, attendance lines | `src/tokens/toddle.css`: Mzizi's globals plus a small bridge |
| **The extension's own** | the toolbar menu, the settings page, the welcome page                            | `src/pages/shared/page.css`: Mzizi's globals                 |

Mzizi's stylesheet is written for a page (tokens on `:root`, the brand on
`[data-brand]`). Inside Toddle, `hostTokens` (`src/runtime/shadow-css.ts`)
retargets both to the shadow root's `:host`, and turns Mzizi's `rem` into
`px`, since Toddle sets its own root font size. `toddle.css` then answers
the few names the in-Toddle stylesheets read that Mzizi does not define
(`--gap-8`, `--type-body-size`, `--glyph`...), each from a Mzizi token.

So a component is written once, with semantic classes (`bg-card`,
`text-muted-foreground`, `gap-sm`, `p-md`, `text-small`), and looks the
same on both surfaces. Mzizi's headless base is **Radix**; where a
registry component's classes name Base UI's attributes (`data-checked`,
`data-horizontal`), the vendored copy maps them to Radix's
(`data-state`, `data-orientation`) and says so in its header.

Rules, after Mzizi's N1 rule:

- Only the token files define a value. A component names no colour, no
  pixel size outside the scale, and no raw palette class (`bg-red-500`).
- Spacing and sizes meet Mzizi's floor (below); nothing goes under it.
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

| Cluster         | Made of                                    | For                                                                                          |
| --------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `SettingRow`    | Item, Switch, Badge                        | One setting: name, what it does, the switch; a lock note when a school sets it               |
| `SettingsGroup` | Field set, legend, description             | A category of settings with its heading and a line of explanation                            |
| `LoadState`     | Spinner, Empty, Button                     | Loading, empty and could-not-load states, with Retry, in one shape everywhere                |
| `StatusLine`    | a polite live region                       | What just happened ("Copied 3 email addresses"), said once to screen readers                 |
| `CopyAction`    | Button, `copyText`                         | Copy to the clipboard on a person's click only, and say whether it worked                    |
| `BulkEmailBar`  | Button (as a link), CopyAction, StatusLine | Email everyone in a list, or copy all their addresses: teachers, advisors, contacts, a class |

Planned next: `PersonRow` (Item, Avatar, MailLink, Phone, message button),
`Section` (heading with actions), `Expander` (Collapsible with its trigger
row), `Tooltip` once the portal question is settled.

## Radius

Mzizi's radius tokens, one per kind of thing, never a raw size:

- a surface (a card, a container, a section, a tab list): `--r-card`;
- an item inside a surface (a tab, a nav item): `--r-md`;
- a button, an icon button, a badge: `--r-button` / `--r-badge` (round).

## Network: what is needed, when it is needed

Nothing is asked of Toddle until it is shown, and a part that is switched
off asks for nothing. What a teacher is about to open may be asked a
moment early, on intent: a pointer resting on a student (their roster), on
the Timetable tab (the week) or on Class lists (the classes), or focus
arriving there. One request each, from the same cache the click reads, so
an intent never doubles a request and never fetches more than the click
would.

## Switches: buckets, modules and parts

Everything the extension adds goes into a module (owner, 2 December
2026), with a switch a teacher or a school can set, as granular as it can
usefully be. `src/lib/modules.ts` defines each bucket (where on Toddle),
module and part once, with a short line for the menu and a full one for
the pages; the menu, the welcome page and the settings page all draw from
it (`pages/shared/BucketSwitches`), and `modules.test.ts` fails a switch
or a feature without a place there.

The settings page is Mzizi's dashboard shell: the `sidebar` (vendored in
`ui/`, with `sheet`, `tooltip` and `hooks/use-mobile`) as a fixed rail with
the extension's mark and name at the top, the pages as its menu and the
version at its foot, and the page in the `SidebarInset` beside it, each
split into Mzizi `tabs`, so nothing needs a long scroll. On a narrow window
the rail folds away behind a button. The address's `#page/tab` names what
is shown.

## Accessibility floor

Every cluster meets these, and the tests hold them to it:

- A visible keyboard focus ring (the one rule in each surface's stylesheet).
- Every control has an accessible name; a switch or checkbox is labelled by
  its row's name and described by its description.
- State is said in words, not colour alone (a locked setting says who set
  it; a disabled action's tooltip says why).
- Status changes go through a polite live region, once.
- Mzizi's desktop floor: hit regions at least 24px, controls drawn at
  least 28px, body text 15px at 1.5 line height; padding at least 14px,
  9px between controls, 7px from a label to its field.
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
