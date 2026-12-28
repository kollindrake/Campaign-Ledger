import { rolesUpgrade } from './auth/roles-upgrade';
import type { Campaign, CampaignTheme, Entry, LedgerData, Theme } from '#lib/types';
import { seedRelations } from './seed-relations';
import { seedWorldbuilding } from './seed-worldbuilding';
import { knowledgeUpgrade } from './knowledge';
import { worldify, type Pre8 } from './worldify';
import { accountsUpgrade, gmRolesUpgrade, ownerUpgrade, securityUpgrade } from './auth/upgrade';
import { avatarsUpgrade, avatarSeedsUpgrade } from './avatars';
import { mapsUpgrade } from './maps/defaults';
import { identifiersUpgrade } from './identifiers-upgrade';
import { builtInLook } from './former-presets';

// Versioned migrations for the ledger store. Each step takes the data at
// version N and returns it at N + 1, keeping every existing campaign, entry,
// account and bookmark. The store backs the file up before running them.
//
// Each table here maps onto a PostgreSQL table from the engineering brief
// (themes: campaign_themes with a jsonb column), so the steps can be replayed
// as SQL when the store moves to Postgres.

export const CURRENT_VERSION = 22;

type Raw = Record<string, unknown> & { version: number };

const steps: Record<number, (d: Raw) => Raw> = {
	// v3 -> v4: per-campaign themes. No stored theme means "Ledger default",
	// so every existing dashboard looks exactly as it did.
	3: (d) => ({ ...d, version: 4, themes: [] }),
	// v4 -> v5: the "Previously on" dashboard section. It is added switched
	// off at the end of each campaign's list, so dashboards look the same
	// until a GM turns it on in Settings.
	4: (d) => ({
		...d,
		version: 5,
		campaigns: (d.campaigns as Campaign[]).map((c) =>
			c.sections.some((s) => s.type === 'last-session')
				? c
				: { ...c, sections: [...c.sections, { id: 's-last-session', type: 'last-session', title: 'Previously on', enabled: false }] }
		)
	}),
	// v5 -> v6: relations between entries. The sample relations are added
	// only where both ends are demo entries that still exist, so a ledger with
	// its own entries starts with an empty Relations page.
	5: (d) => ({ ...d, version: 6, relations: seedRelations((d.entries as never as { id: string; campaignId: string; deletedAt?: string | null }[]).filter((e) => !e.deletedAt)) }),
	// v6 -> v7: timelines, reminders, properties, property kits and webhooks.
	// Seven new tables (each maps to its own PostgreSQL table keyed by
	// campaign). Nothing existing is rewritten: entries, calendars and
	// campaigns keep every field. Sample rows are added only next to demo
	// entries that still exist; calendar extras (moons, seasons, a parent) only
	// fill fields that are unset. The new "Campaign Settings" navigation group is
	// appended so GMs can reach Property Kits.
	6: (d) => {
		const entries = d.entries as Pre8<Entry>[];
		const wb = seedWorldbuilding(entries.filter((e) => !e.deletedAt));
		const taken = new Set(entries.map((e) => e.id));
		// a sample timeline whose id is already used is skipped with its rows
		const added = new Set(wb.entries.filter((e) => !taken.has(e.id)).map((e) => e.id));
		return {
			...d,
			version: 7,
			campaigns: (d.campaigns as Campaign[]).map((c) => (c.navGroups.includes('config') ? c : { ...c, navGroups: [...c.navGroups, 'config'] })),
			entries: [
				...entries.map((e) => {
					const patch = e.calendar && wb.calendarPatches[e.id];
					if (!patch) return e;
					const fill = Object.fromEntries(Object.entries(patch).filter(([k]) => (e.calendar as unknown as Record<string, unknown>)[k] === undefined));
					return { ...e, calendar: { ...e.calendar!, ...fill } };
				}),
				...wb.entries.filter((e) => !taken.has(e.id))
			],
			properties: wb.properties,
			propertyKits: wb.propertyKits,
			reminders: wb.reminders,
			timelineEras: wb.timelineEras.filter((x) => added.has(x.timelineId)),
			timelineElements: wb.timelineElements.filter((x) => added.has(x.timelineId)),
			webhooks: [],
			webhookDeliveries: []
		};
	},
	// v7 -> v8: worlds. Each campaign becomes its own world; entries get a
	// world, a slug and a directory; lore becomes world-level while sessions
	// and player characters stay with their campaign. See ./worldify.
	7: (d) => worldify(d) as Raw,
	// v8 -> v9: knowledge management. Relationship types per world; relations
	// gain a type, description and fields. See ./knowledge.
	8: (d) => knowledgeUpgrade(d) as Raw,
	// v9 -> v10: accounts and sign-in. Users become pending accounts (GMs as
	// Game Masters) with no password; four new tables for password hashes,
	// invitation links, sessions and the audit log. See ./auth/upgrade.
	9: (d) => accountsUpgrade(d),
	// v10 -> v11: Game Master, Assistant Game Master and Player replace
	// Administrator and Player; audit entries keep who did it and in what role.
	10: (d) => gmRolesUpgrade(d),
	// v11 -> v12: account avatars. Every account gets a stored avatar on its
	// user doc (no upload). See ./avatars.
	11: (d) => avatarsUpgrade(d),
	// v12 -> v13: world maps (maps, map categories, marker categories, markers).
	// Each world gets the starter marker categories. See ./maps/defaults.
	12: (d) => mapsUpgrade(d),
	// v13 -> v14: account security (two-factor, persistent sign-in limits,
	// security settings). See ./auth/upgrade.
	13: (d) => securityUpgrade(d),
	// v14 -> v15: the Campaign Owner (the Game Master who ran setup) and the
	// suspended status. See ./auth/upgrade.
	14: (d) => ownerUpgrade(d),
	// v15 -> v16: every account gets a stored avatar seed (###username###,
	// random digits; first drawn as robots, now identicons); uploaded
	// pictures are kept. See ./avatars.
	15: (d) => avatarSeedsUpgrade(d),
	// v16 -> v17: data import (Campaign Settings → Data Management). Two new
	// tables, empty: import runs (history and rollback) and saved mapping
	// presets. Nothing existing changes.
	16: (d) => importsUpgrade(d),
	// v17 -> v18: entry unique identifiers. Every entry's address becomes a
	// readable identifier (red_olive_grove); the old address redirects. See
	// ./identifiers-upgrade.
	17: (d) => identifiersUpgrade(d),
	// v18 -> v19: account types (Master, Operator, Standard User), assignable
	// roles and per-directory permissions; nothing is published to the public
	// site. See ./auth/roles-upgrade and docs/accounts-and-roles.md. Saved
	// themes that never touched the old default shape take the new one.
	18: (d) => rolesUpgrade({ ...d, themes: themesUpgrade(d.themes) }),
	// Theme presets are gone: a theme saved from one goes back to the built-in
	// look, keeping its custom CSS, images and anything changed on top. No
	// PostgreSQL schema change.
	19: (d) => ({ ...d, version: 20, themes: presetsUpgrade(d.themes) }),
	// v20 -> v21: active themes still using the former default heading now follow Share Tech.
	20: (d) => ({ ...d, version: 21, themes: defaultFontsUpgrade(d.themes) }),
	// v21 -> v22: members can have campaign-wide permission overrides
	// (User.permissionOverrides). Nobody has any yet, so nobody's access
	// changes. The version still moves on, because an older build would ignore
	// a Deny and open what it closes.
	21: (d) => ({ ...d, version: 22 })
};

/**
 * Themes store every setting, so one saved only for its banner also froze the
 * old default corners, shadow and heading font. Where all three shape values
 * are still the old defaults they follow the new ones; anything a Game Master
 * changed, and earlier published versions, stay as they are.
 */
export function themesUpgrade(rows: unknown): unknown[] {
	type T = { shape?: Record<string, unknown>; type?: Record<string, unknown> };
	const next = (theme: T): T => {
		const s = theme?.shape;
		if (!s || s.radius !== 10 || s.borderWidth !== 1 || s.shadow !== 'subtle') return theme;
		return { ...theme, shape: { ...s, radius: 4, shadow: 'hard' }, type: theme.type?.headingFont === 'fraunces' ? { ...theme.type, headingFont: 'chakra-petch' } : theme.type };
	};
	return ((rows as { published?: { theme: T } | null; drafts?: { theme: T }[] }[]) ?? []).map((r) => ({
		...r,
		published: r.published ? { ...r.published, theme: next(r.published.theme) } : r.published,
		drafts: (r.drafts ?? []).map((x) => ({ ...x, theme: next(x.theme) }))
	}));
}

/**
 * v19 -> v20. The published version a preset made goes to the top of the
 * history, so Restore can bring it back; named copies in the library stay.
 */
export function presetsUpgrade(rows: unknown): CampaignTheme[] {
	return ((rows as CampaignTheme[]) ?? []).map((r) => {
		const drafts = (r.drafts ?? []).map((x) => ({ ...x, theme: builtInLook(x.theme) }));
		if (!r.published) return { ...r, drafts };
		const theme = builtInLook(r.published.theme);
		if (theme === r.published.theme) return { ...r, drafts };
		return { ...r, published: { ...r.published, theme }, history: [r.published, ...(r.history ?? [])].slice(0, 10), drafts };
	});
}

function defaultFontsUpgrade(rows: unknown): CampaignTheme[] {
	const update = (theme: Theme): Theme => {
		const { type } = theme;
		if (type?.headingFont !== 'chakra-petch' || type.headingWeight !== 600 ||
			type.bodyFont !== 'ledger' || type.uiFont !== 'ledger') return theme;
		return { ...theme, type: { ...type, headingFont: 'share-tech', headingWeight: 400 } };
	};
	return ((rows as CampaignTheme[]) ?? []).map((row) => ({
		...row,
		published: row.published ? { ...row.published, theme: update(row.published.theme) } : row.published,
		drafts: (row.drafts ?? []).map((draft) => ({ ...draft, theme: update(draft.theme) }))
	}));
}

/** v16 -> v17 (also used for the demo seed): empty import history and mapping presets. */
export function importsUpgrade<T extends Record<string, unknown>>(d: T): T & { version: number } {
	return { ...d, version: 17, imports: (d.imports as unknown[]) ?? [], importPresets: (d.importPresets as unknown[]) ?? [] };
}

export class MigrationError extends Error {}

/** Bring stored data up to CURRENT_VERSION. Returns null when the data predates migrations (v1, v2 demo seeds). */
export function migrate(raw: Raw): { data: LedgerData; from: number } | null {
	const from = raw.version;
	if (typeof from !== 'number') return null;
	if (from > CURRENT_VERSION) {
		throw new MigrationError(
			`The ledger data file is version ${from}, newer than this build understands (${CURRENT_VERSION}). Update the app instead of downgrading; the file was left untouched.`
		);
	}
	if (from < 3) return null;
	let d = raw;
	while (d.version < CURRENT_VERSION) {
		const step = steps[d.version];
		if (!step) throw new MigrationError(`No migration from version ${d.version}.`);
		d = step(d);
	}
	return { data: d as unknown as LedgerData, from };
}
