# The phone layout

Campaign Ledger has a layout of its own on phones: other navigation, colours, type and spacing, on the same addresses, data, accounts and permissions as the desktop. Links work on either. The desktop layout does not change.

![Dashboard, World, an entry, editing with the keyboard open, and Search on a phone](images/mobile/phone-1.jpg)

![More, a rulebook, a map marker and Campaign Settings on a phone](images/mobile/phone-2.jpg)

## Which layout a screen gets

The space there is decides, not the device. The three queries are in `src/lib/mobile/viewport.ts`; styles repeat them word for word, and a test checks the copies.

| Screen | Layout |
| --- | --- |
| Up to 640 px wide | Phone, with tabs along the bottom |
| 641 to 860 px wide (tablets held upright) | Phone, with the tabs in a rail on the left |
| Up to 960 px wide and at most 500 px high (phones on their side) | Phone, with the rail; the top bar scrolls away with the page |
| Anything else (tablets on their side, computers) | Desktop |

A narrow window on a computer gets the phone layout too, and turning a device can switch between them.

## Getting around

- **Tabs:** Dashboard, World, Rules, Search and More. Where a member has no rulebooks to read, Maps takes the place of Rules.
- **A tab remembers where it was left,** down to the line: go from an entry to a rule and back, and the entry is where it was. Pressing the tab you are in opens its first page. This is kept in memory only and is gone after a reload.
- **Back** returns to the page before. Opened from a link, with no page before, it goes one level up; so it does after saving, instead of back into the form.
- **More** holds everything else a member may open, Preferences and Campaign Settings. The account (profile, Preview as player, Sign out) stays in view below it.
- **Search** shows results as you type and offers to find the same words in each rulebook.

## Screens

- **Dashboard:** shortcuts to write a note, the last session, bookmarks and recent changes come first, then the campaign's own sections.
- **Entries:** the text comes first. Details, properties, relations and the rest are closed sections that show how much is in them. Edit floats at the bottom right.
- **Forms:** Save is in a bar that replaces the tabs and rides on top of the on-screen keyboard. Leaving a form with changes asks first.
- **Rulebooks:** one column of pages. Contents, the page number and search are in one bar; zoom, download and full screen are behind View. The page layout chosen on a desktop is kept for the desktop.
- **Maps:** tools along the bottom, details of a marker in a panel over the map. The minimap starts closed.
- **Campaign Settings:** one button opens a list of all the pages this member may use. Tables of members, sessions and imports are cards. The data import wizard's review tables scroll sideways inside their own box; a computer suits them better.

## Look

Tokens are at the top of `src/mobile.css`: a flat near-black page, hairline rows instead of boxes, no offset shadows, larger text, 16 px fields (so iOS does not zoom in) and targets of about 44 px. The phosphor lines stay in the top bar only. A campaign's own theme still sets its palette, accent and fonts.

## Working on it

- Components that only the phone uses are in `src/lib/components/mobile/`. `Fold.svelte` wraps secondary parts of a page: a closed section on a phone, no box at all on a desktop.
- Phone styles of a shared component go inside the phone query, so the desktop cannot change. Compare desktop screenshots before and after any change to shared markup.
- For a wide table, add the class `phone-cards` and a `data-label` on each cell.
- A bar that must stay above the keyboard gets the class `phone-savebar`; `--kb` is the height the keyboard covers.
- Generated pictures get their own ids per copy (`ownIds` in `src/lib/art`), because a page may hold a hidden copy of the same picture.
- `scripts/verify-mobile.mjs` opens every main page at eight sizes and walks through signing in, finding, editing and saving an entry, the reader, the map and signing out, as staff and as a Standard User.
