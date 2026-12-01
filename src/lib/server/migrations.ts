import type { Campaign, LedgerData } from '#lib/types';

// Versioned migrations for the ledger store. Each step takes the data at
// version N and returns it at N + 1, keeping every existing campaign, entry,
// account and bookmark. The store backs the file up before running them.
//
// Each table here maps onto a PostgreSQL table from the engineering brief
// (themes: campaign_themes with a jsonb column), so the steps can be replayed
// as SQL when the store moves to Postgres.

export const CURRENT_VERSION = 5;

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
	})
};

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
