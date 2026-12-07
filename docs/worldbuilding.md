# Worldbuilding: timelines, calendars, properties and webhooks

Data version 7. Everything here runs inside the Ledger, uses no new dependencies and works with Foundry offline. Every feature goes through the same visibility rule as the rest of the app (`canView`): hidden, deleted, other-campaign and non-member all look the same (404 or simply absent).

## Where things are

| Feature | Where | Who |
| --- | --- | --- |
| Timelines | Time → Timelines; each timeline is an entry (`/c/:slug/e/:id`) | Everyone reads; GMs edit |
| Calendars and reminders | Time → Calendars; month, year and agenda views on each calendar entry; dashboard card | Everyone reads; GMs add reminders and move the date |
| Properties | "Properties" on every entry page, pinned ones in the side column | GMs configure; GMs and a character's own player change values |
| Property Kits | Campaign Settings → Property Kits (`/c/:slug/kits`) | GMs |
| Webhooks | Campaign Settings → Integrations (`/c/:slug/settings/integrations`) | GMs |
| New / edit / delete any entry | "New …" on each list, "Edit" on each entry | GMs |

## Timelines

- A timeline is an entry of kind `timeline` with a type and related entries. Its rows live in `timelineEras` and `timelineElements`.
- **Eras** have a name, abbreviation, start and end year (either may be open), colour, icon, description and visibility. **Elements** have a year (orders them), an optional free-text date label, an optional linked entry, an optional exact date on one of the campaign's calendars, colour, icon, description (with `@` mentions) and visibility.
- Layout is content-based: a central axis with cards alternating left and right, collapsible eras and cards, Expand all / Collapse all, filters by era, linked entry kind and tag, and a single column under 720px.
- Ordering is automatic by year. Dragging a card (or the move buttons, for keyboard use) switches that era to "Manual order"; **Sort by year** goes back. Eras can be reordered the same way.
- An element about an entry the viewer can't see is left out, so it can't give the entry away. One about a deleted entry stays, labelled as removed.

## Calendars

The engine (`src/lib/calendar.ts`) never uses `Date` and never loops over years: day numbers come from a closed-form count of leap days, so any year from −2,000,000,000 to 2,000,000,000 works in constant time. The unit tests check it against JavaScript's Gregorian dates and at both ends of the range.

- Months with their own lengths, weekdays and first weekday, leap rules (`month, days, every, offset`), optional year zero, eras and a year suffix, seasons, moons with phases, and two date formats (`{day} {month} {year}` or Kanka-style `d M y`).
- **Today** is shared: calendars that follow the campaign day all move together, so two calendars always describe the same moment. A calendar can keep its own date instead.
- **Parent calendars.** A child shows its parent's reminders (dashed, "from Harbor Reckoning"); they can only be changed on the parent.
- **Reminders** can be one day or several, repeat yearly, monthly or weekly (day-of-month is clamped in short months), point at an entry, and be GM-only. A reminder about an entry the viewer can't see is hidden.
- **Advancing.** GMs move the date by −1/+1/+7 days or set it, on the calendar page or the dashboard card. Automatic advancement moves one day per real day (UTC); it records the last day it ran, so it catches up after downtime and never advances twice.
- The dashboard card shows a compact month, today's items and upcoming reminders. Pick which calendars it shows in Settings.

## Properties and Property Kits

- Types: text, number, checkbox, dropdown, paragraph (with `@` mentions), entry reference, formula, random, and section headings.
- Each property can be GM-only, pinned to the side column, have an icon, a description, a default, and (numbers) a minimum and maximum, which may themselves be formulas like `{MaxHP}`.
- **Formulas** use `{Property name}`, `{name}`, `+ − × ÷`, parentheses and `floor ceil round abs min max`. They are parsed by a small recursive-descent parser (`src/lib/formula.ts`): no `eval`, no `Function`, length and depth limits. Circular references and division by zero show as errors on the property.
- **No leaks through formulas.** A shared formula that uses a GM-only value shows "Hidden" to players instead of a number. The same applies to a range bound that is GM-only.
- **Random** properties roll once (a range like `1-100` or a list of choices) when added or when a kit is applied, and can be re-rolled by the GM.
- **Kits** are reusable property sets, optionally suggested for some kinds. Apply one when creating an entry, from the kit page to ticked entries, or in bulk from a list. Properties are matched by name: missing ones are added, existing values are kept unless "Replace" is ticked. Kits never sync on their own; deleting a kit keeps what it added.

## Webhooks

- Events: entry created, modified or deleted, property modified, calendar date advanced, reminder created, timeline modified. Filter by kind of entry and by tags.
- Two formats: a chat message from a template (`{name} {action} {who} {type} {campaign} {url} {timestamp}`, sent as `content` and `text` so Discord and Slack both read it) or structured JSON.
- **Safety.** HTTPS only, no credentials in the URL, no redirects followed, 10-second timeout. Local and private destinations are refused when saving, and every address a host name resolves to is checked again at connect time (so DNS rebinding can't reach localhost, the LAN or cloud metadata).
- **Signing.** Each request carries `X-Ledger-Event`, `X-Ledger-Delivery`, `X-Ledger-Timestamp` and `X-Ledger-Signature: sha256=<hex>`, an HMAC-SHA256 of `<timestamp>.<body>` with the hook's secret. The secret is shown once when created or regenerated and never sent to the browser again.
- **GM-only material is left out** unless "Include GM-only material" is ticked on that hook.
- **Delivery.** Events are queued in the ledger after the change is saved (a broken hook never blocks a save) and sent by an in-process worker. Failures retry after 30 s, 2 min, 10 min and 1 h (5 attempts); 4xx answers other than 408 and 429 stop at once. The page shows recent deliveries with their attempts and body, a **Send test** button and **Retry now**.

## Data model (version 7)

New collections on the ledger, each row carrying `campaignId` so they map one-to-one onto PostgreSQL tables with a foreign key and an index on `(campaign_id, …)`:

| Collection | Key fields |
| --- | --- |
| `properties` | `entryId`, `name`, `type`, `value` (JSON), `visibility`, `pinned`, `order`, `formula`, `min`, `max`, `options[]`, `random`, `kitId` |
| `propertyKits` | `name`, `entryKinds[]`, `properties[]` (JSON definitions), `visibility` |
| `reminders` | `calendarId`, `entryId`, `start` and `end` as `{year, month, day}`, `recurrence`, `visibility`, `color` |
| `timelineEras` | `timelineId`, `name`, `abbreviation`, `startYear`, `endYear`, `order`, `sort` (`auto`/`manual`) |
| `timelineElements` | `timelineId`, `eraId`, `entryId`, `year`, `dateLabel`, `calendarDate`, `order`, `visibility` |
| `webhooks` | `url`, `events[]`, `entryKinds[]`, `tags[]`, `type`, `template`, `secret`, `includePrivate`, `enabled` |
| `webhookDeliveries` | `webhookId`, `event`, `body`, `state`, `attempts[]`, `nextAttemptAt` |

Entries gain an optional `timeline` detail, and `calendar` details gain optional `yearZero`, `suffix`, `formatStyle`, `parentId`, `currentDay` (null = follows the campaign), `seasons`, `moons`, `leapRules`, `firstWeekday` and `autoAdvance`. Campaigns gain the `config` navigation group.

### Migration 6 → 7

Non-destructive: a backup (`ledger.json.v6.bak`) is written first, no existing field is changed, and new calendar settings only fill fields that are unset. Sample timelines, kits, reminders and properties are added only next to demo entries that still exist, and a sample whose id is already taken is skipped along with its rows. A file from a newer build is refused, not overwritten.

## Tests

- `src/lib/calendar.test.ts`: the engine against JavaScript's Gregorian dates, year zero, ±2,000,000,000, leap rules, formats, moons, seasons, recurring reminders.
- `src/lib/properties.test.ts`: formulas, circular references, hidden-value protection, ranges, random values, kits, timeline ordering.
- `src/lib/server/worldbuilding.test.ts`: migration from a real v6 ledger, persistence across a restart (temporary data file, modules reloaded), GM-only protection, campaign isolation, deleting and restoring, calendar inheritance, automatic advancement, webhook filtering, signing, retries and secret handling.
- `scripts/verify-worldbuilding.mjs`: Playwright journeys for all of the above as a GM, a player and on a phone.

## Known limits

- The JSON file store is single-process; webhook delivery and automatic advancement run in that process. Moving to PostgreSQL would move the queue to a table with `SELECT … FOR UPDATE SKIP LOCKED`.
- Automatic advancement checks on the first request each minute, not on a timer, so an idle server catches up when the next request arrives.
- Formulas cover arithmetic and a few functions; there are no conditionals or text functions yet.
- Timeline drag and drop uses HTML5 drag events, which touch screens don't fire; on phones use the move buttons.
- Webhook history keeps the last 50 deliveries per hook.
