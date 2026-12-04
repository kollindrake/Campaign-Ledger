import type { Art, Campaign, CharacterSheet, InventoryItem, LedgerData, SyncStatus, User } from '#lib/types';

// SAMPLE DATA ONLY. The Foundry VTT integration is not built yet; these
// screens exist for visual review. Nothing here talks to Foundry, and nothing
// is written anywhere: "Sync now", "Test connection" and the forms return
// canned results. Replace this module with the real link and snapshot tables
// when the integration is built (see docs/foundry-mock.md).

export const MOCK_NOTICE = 'Sample data for review. Foundry is not connected yet, so nothing here is read from or written to Foundry.';

export const MOCK_WORLD = {
	campaignSlug: 'glass-prairie',
	worldId: 'glass-prairie',
	worldTitle: 'The Glass Prairie',
	publicUrl: 'https://vtt.example.com',
	foundryVersion: '13.348',
	systemId: 'dnd5e',
	systemTitle: 'Dungeons & Dragons Fifth Edition',
	systemVersion: '5.1.2',
	moduleVersion: '0.1.0'
};

export interface MockLink {
	userId: string;
	actorId: string | null;
	characterEntryId: string | null;
	status: SyncStatus | 'unlinked';
	detail: string | null;
	lastAttemptMin: number | null;
	lastSuccessMin: number | null;
	nextAttemptMin: number | null;
}

// Minutes are relative to "now" so the labels always read naturally.
const LINKS: MockLink[] = [
	{ userId: 'u-dana', actorId: 'Jx4bR2kQm9TzW1aE', characterEntryId: 'gp-juniper', status: 'ok', detail: null, lastAttemptMin: 12, lastSuccessMin: 12, nextAttemptMin: 18 },
	{ userId: 'u-sam', actorId: 'Cb7wN0pLs3VdQ8rY', characterEntryId: 'gp-cato', status: 'offline', detail: 'No Foundry client with the Ledger module is connected to this world.', lastAttemptMin: 6, lastSuccessMin: 164, nextAttemptMin: 4 },
	{ userId: 'u-priya', actorId: 'Rk2mT6yHf1GzP5cU', characterEntryId: 'gp-rook', status: 'ok', detail: null, lastAttemptMin: 12, lastSuccessMin: 12, nextAttemptMin: 18 },
	{ userId: 'u-tomas', actorId: 'Zm9qE4uXw7BnK2sD', characterEntryId: 'gp-zeke', status: 'missing', detail: 'Foundry has no actor with this ID in the world. It may have been deleted or moved to another world.', lastAttemptMin: 12, lastSuccessMin: 2900, nextAttemptMin: 18 },
	{ userId: 'u-lee', actorId: null, characterEntryId: 'gp-hester', status: 'unlinked', detail: 'Invitation sent, not used yet.', lastAttemptMin: null, lastSuccessMin: null, nextAttemptMin: null }
];

export const MOCK_INVITATIONS = [
	{ id: 'inv-1', hint: 'GP-7Q…K2', actorId: 'Hq3vL8nA0eYt6WbM', note: 'Hester Quill (Lee)', createdMin: 60 * 26, expiresInDays: 6, state: 'open' as const },
	{ id: 'inv-2', hint: 'GP-4M…X9', actorId: 'Jx4bR2kQm9TzW1aE', note: 'Juniper Ashby (Dana)', createdMin: 60 * 24 * 9, expiresInDays: null, state: 'used' as const }
];

/** Sample codes the signup and change-character forms recognise, so every message can be reviewed. */
export const MOCK_CODES = {
	valid: { code: 'GP-7QXR-K2', actorId: 'Hq3vL8nA0eYt6WbM', characterName: 'Hester Quill' },
	claimedActor: 'Jx4bR2kQm9TzW1aE',
	offlineActor: 'Cb7wN0pLs3VdQ8rY'
};

export const ACTOR_ID = /^[A-Za-z0-9]{16}$/;

export function hasMockWorld(campaign: Campaign) {
	return campaign.slug === MOCK_WORLD.campaignSlug;
}

export function mockLinks(campaign: Campaign): MockLink[] {
	if (!hasMockWorld(campaign)) return [];
	return LINKS.filter((l) => campaign.members.some((m) => m.userId === l.userId));
}

export function mockLinkFor(campaign: Campaign, viewer: User): MockLink | null {
	return mockLinks(campaign).find((l) => l.userId === viewer.id) ?? null;
}

const ago = (min: number | null) => (min === null ? null : new Date(Date.now() - min * 60_000).toISOString());
const ahead = (min: number | null) => (min === null ? null : new Date(Date.now() + min * 60_000).toISOString());

export interface CharacterView {
	actorId: string;
	art: Art | undefined;
	sheet: CharacterSheet;
	items: InventoryItem[];
	categories: string[];
	status: SyncStatus;
	detail: string | null;
	lastAttemptAt: string | null;
	lastSuccessAt: string | null;
	nextAttemptAt: string | null;
}

// A D&D 5e-style character, built from explicitly chosen fields (the shape the
// real integration will send). Unknown values are null, never 0.
function sheetFor(name: string, title: string): CharacterSheet {
	return {
		name,
		portrait: null,
		actorType: 'character',
		systemId: MOCK_WORLD.systemId,
		facts: [
			{ label: 'Level', value: '5' },
			{ label: 'Class', value: title === 'Scout' ? 'Ranger 4 / Rogue 1' : title === 'Glass-cutter' ? 'Artificer 5' : 'Cleric 5' },
			{ label: 'Species', value: title === 'Glass-cutter' ? 'Dwarf' : 'Human' },
			{ label: 'Background', value: title === 'Scout' ? 'Outlander' : 'Guild Artisan' }
		],
		stats: [
			{ label: 'Hit points', value: 31, max: 44 },
			{ label: 'Armor class', value: 15 },
			{ label: 'Speed', value: 30 },
			{ label: 'Proficiency', value: 3 },
			{ label: 'Passive Perception', value: 16 },
			{ label: 'Inspiration', value: null }
		],
		currency: [
			{ label: 'pp', amount: 0 },
			{ label: 'gp', amount: 142 },
			{ label: 'ep', amount: 0 },
			{ label: 'sp', amount: 37 },
			{ label: 'cp', amount: 9 }
		]
	};
}

const ITEMS: InventoryItem[] = [
	{ id: 'i01', name: 'Longbow', category: 'Weapons', quantity: 1, equipped: true, weight: 2, weightUnit: 'lb' },
	{ id: 'i02', name: 'Shortsword', category: 'Weapons', quantity: 2, equipped: true, weight: 2, weightUnit: 'lb' },
	{ id: 'i03', name: 'Arrows', category: 'Consumables', quantity: 37, equipped: null, weight: 0.05, weightUnit: 'lb' },
	{ id: 'i04', name: 'Studded leather armor', category: 'Equipment', quantity: 1, equipped: true, weight: 13, weightUnit: 'lb' },
	{ id: 'i05', name: 'Potion of healing', category: 'Consumables', quantity: 0, equipped: null, weight: 0.5, weightUnit: 'lb' },
	{ id: 'i06', name: 'Glass-plain goggles', category: 'Equipment', quantity: 1, equipped: false, weight: null, weightUnit: null },
	{ id: 'i07', name: "Thieves' tools", category: 'Tools', quantity: 1, equipped: null, weight: 1, weightUnit: 'lb' },
	{ id: 'i08', name: "Cartographer's tools", category: 'Tools', quantity: 1, equipped: null, weight: 6, weightUnit: 'lb' },
	{ id: 'i09', name: 'Rations (1 day)', category: 'Consumables', quantity: 6, equipped: null, weight: 2, weightUnit: 'lb' },
	{ id: 'i10', name: 'Waterskin', category: 'Equipment', quantity: 2, equipped: null, weight: 5, weightUnit: 'lb' },
	{ id: 'i11', name: 'Unidentified ring', category: 'Loot', quantity: 1, equipped: false, weight: null, weightUnit: null },
	{ id: 'i12', name: 'Freight manifest, torn', category: 'Loot', quantity: 1, equipped: null, weight: 0, weightUnit: 'lb' },
	{ id: 'i13', name: 'Backpack', category: 'Containers', quantity: 1, equipped: true, weight: 5, weightUnit: 'lb' },
	{ id: 'i14', name: 'Hempen rope (50 ft)', category: 'Equipment', quantity: 1, equipped: null, weight: 10, weightUnit: 'lb' }
];

/** The player's own character, or null. Only ever built for the signed-in viewer. */
export function mockCharacterFor(data: LedgerData, campaign: Campaign, viewer: User, stateOverride?: string | null): CharacterView | null {
	const link = mockLinkFor(campaign, viewer);
	if (!link || !link.actorId) return null;
	const entry = data.entries.find((e) => e.id === link.characterEntryId);
	const status = (['ok', 'offline', 'missing', 'pending', 'forbidden', 'error'] as const).find((s) => s === stateOverride) ?? (link.status as SyncStatus);
	const offline = status === 'offline';
	const pending = status === 'pending';
	return {
		actorId: link.actorId,
		art: entry?.image,
		sheet: sheetFor(entry?.name ?? 'Unnamed character', entry?.character?.title ?? ''),
		items: pending ? [] : ITEMS,
		categories: [...new Set(ITEMS.map((i) => i.category))].sort(),
		status,
		detail:
			status === link.status
				? link.detail
				: offline
					? 'No Foundry client with the Ledger module is connected to this world.'
					: status === 'missing'
						? 'Foundry has no actor with this ID in the world. It may have been deleted or moved to another world.'
						: status === 'forbidden'
							? "The Ledger's Foundry account can no longer see this actor."
							: null,
		lastAttemptAt: ago(offline ? 6 : (link.lastAttemptMin ?? 12)),
		lastSuccessAt: pending ? null : ago(offline ? 164 : status === 'missing' ? 2900 : (link.lastSuccessMin ?? 12)),
		nextAttemptAt: ahead(offline ? 4 : (link.nextAttemptMin ?? 18))
	};
}

/** GM view of every player's link. Names come from the Ledger; nothing from the actor beyond its name. */
export function mockGmRows(data: LedgerData, campaign: Campaign) {
	return mockLinks(campaign).map((l) => {
		const entry = data.entries.find((e) => e.id === l.characterEntryId);
		return {
			userId: l.userId,
			player: data.users.find((u) => u.id === l.userId)?.name ?? 'Unknown player',
			character: l.actorId ? (entry?.name ?? null) : null,
			art: entry?.image,
			actorId: l.actorId,
			status: l.status,
			detail: l.detail,
			lastAttemptAt: ago(l.lastAttemptMin),
			lastSuccessAt: ago(l.lastSuccessMin),
			nextAttemptAt: ahead(l.nextAttemptMin)
		};
	});
}

export type ClaimResult =
	| { ok: true; characterName: string; worldTitle: string }
	| { ok: false; kind: 'format' | 'code' | 'unavailable' | 'notfound' | 'claimed' | 'mismatch'; field: 'actorId' | 'code'; message: string };

/**
 * Canned version of the claim check, so every outcome can be reviewed.
 * The real check: the invitation must be unused, unexpired, for this campaign
 * and for exactly this actor; Foundry must confirm the actor exists in the
 * campaign's world; and the actor must not be linked to anyone else. The
 * Actor ID alone never grants access.
 */
export function mockVerifyClaim(codeRaw: string, actorRaw: string, opts: { requireCode: boolean }): ClaimResult {
	const code = codeRaw.trim().toUpperCase();
	// Accept a pasted UUID ("Actor.Hq3v…") as well as the bare ID.
	const actorId = actorRaw.trim().replace(/^Actor\./, '');
	if (!ACTOR_ID.test(actorId)) {
		return { ok: false, kind: 'format', field: 'actorId', message: 'A Foundry Actor ID is exactly 16 letters and numbers, like Hq3vL8nA0eYt6WbM. Check for a missing or extra character.' };
	}
	if (opts.requireCode && code !== MOCK_CODES.valid.code) {
		return { ok: false, kind: 'code', field: 'code', message: "We don't recognise that invitation code. Codes are single-use and expire after 7 days; ask your GM for a new one." };
	}
	if (actorId === MOCK_CODES.offlineActor) {
		return { ok: false, kind: 'unavailable', field: 'actorId', message: "We couldn't reach Foundry to check this character. Nothing was saved; try again in a few minutes, or ask your GM to open the world." };
	}
	const known = new Set([...LINKS.map((l) => l.actorId), MOCK_CODES.valid.actorId]);
	if (!known.has(actorId)) {
		return { ok: false, kind: 'notfound', field: 'actorId', message: `There's no character with that ID in the ${MOCK_WORLD.worldTitle} world. Check for typos, or copy the ID again from Foundry.` };
	}
	if (actorId === MOCK_CODES.claimedActor) {
		return { ok: false, kind: 'claimed', field: 'actorId', message: 'That character is already linked to another player. If it should be yours, ask your GM.' };
	}
	if (actorId !== MOCK_CODES.valid.actorId) {
		return { ok: false, kind: 'mismatch', field: 'actorId', message: 'Your invitation is for a different character. Use the Actor ID your GM gave you with this code.' };
	}
	return { ok: true, characterName: MOCK_CODES.valid.characterName, worldTitle: MOCK_WORLD.worldTitle };
}
