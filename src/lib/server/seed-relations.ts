import type { Relation as Relation8, RelationTone, Visibility } from '#lib/types';

// Written in the version 7 shape; ./worldify adds worlds (data version 8).
type Relation = Omit<Relation8, 'worldId' | 'campaignId' | 'typeId' | 'description' | 'metadata'> & { campaignId: string };

// Sample relations. [campaign, from, label, to, reverse label (null = one-way), tone, visibility]
type RelationSpec = [string, string, string, string, string | null, RelationTone, Visibility];
const RELATIONS: RelationSpec[] = [
	// The Ninefold Tide: a crowded harbor
	['c-ninefold-tide', 'nt-marr', 'hunts', 'nt-mags', 'evades', 'rival', 'members'],
	['c-ninefold-tide', 'nt-mags', 'secretly informs for', 'nt-marr', 'protects', 'ally', 'gm'],
	['c-ninefold-tide', 'nt-sabine', 'plays cards with', 'nt-iskra', 'plays cards with', 'ally', 'members'],
	['c-ninefold-tide', 'nt-oriel', 'employs', 'nt-pell', 'runs messages for', 'ally', 'members'],
	['c-ninefold-tide', 'nt-oriel', 'distrusts', 'nt-mags', null, 'rival', 'members'],
	['c-ninefold-tide', 'nt-wren', 'supplies lamp oil to', 'nt-tide', null, 'neutral', 'members'],
	['c-ninefold-tide', 'nt-sabine', 'charts the channels of', 'nt-shoals', null, 'neutral', 'members'],
	['c-ninefold-tide', 'nt-lantern', 'smuggles through', 'nt-shoals', null, 'neutral', 'members'],
	['c-ninefold-tide', 'nt-admiralty', 'feuds with', 'nt-lantern', 'feuds with', 'rival', 'members'],
	['c-ninefold-tide', 'nt-teodor', 'keeps the bell-ropes of', 'nt-abbey', null, 'neutral', 'members'],
	// shared, but its far end is GM-only: players never see this line
	['c-ninefold-tide', 'nt-teodor', 'knows the resting place of', 'nt-vault', null, 'neutral', 'members'],
	['c-ninefold-tide', 'nt-dunmore', 'owes money to', 'nt-salt', null, 'rival', 'members'],
	['c-ninefold-tide', 'nt-iskra', 'is heir of', 'nt-dunmore', null, 'ally', 'members'],
	['c-ninefold-tide', 'nt-pell', 'was tailed through', 'nt-ropes', null, 'neutral', 'members'],
	// The Long Spring
	['c-long-spring', 'ls-varga', 'patron of', 'ls-radu', 'pilots for', 'ally', 'members'],
	['c-long-spring', 'ls-varga', 'serves', 'ls-wire', null, 'ally', 'members'],
	['c-long-spring', 'ls-radu', 'knows every shoal near', 'ls-orsova', null, 'neutral', 'members'],
	['c-long-spring', 'ls-lamps', 'opposes', 'ls-wire', 'opposes', 'rival', 'members'],
	['c-long-spring', 'ls-varga', 'suspects', 'ls-forgery', null, 'neutral', 'gm'],
	// The Glass Prairie
	['c-glass-prairie', 'gp-juniper', 'rides point for', 'gp-company', null, 'ally', 'members'],
	['c-glass-prairie', 'gp-hester', 'maps routes across', 'gp-flats', null, 'neutral', 'members'],
	['c-glass-prairie', 'gp-fenn', 'deputized', 'gp-zeke', 'used to ride with', 'ally', 'members'],
	['c-glass-prairie', 'gp-nettie', 'keeps the wells of', 'gp-sixwells', null, 'neutral', 'members'],
	['c-glass-prairie', 'gp-kessler', 'secretly owns', 'gp-company', null, 'neutral', 'gm'],
	['c-glass-prairie', 'gp-marigold', 'mentors', 'gp-juniper', 'trusts', 'ally', 'members'],
	['c-glass-prairie', 'gp-crane', 'patched up', 'gp-rook', null, 'ally', 'members']
];

/** The sample relations, kept to entries that exist in `entries` (used by the seed and the v5 → v6 migration). */
export function seedRelations(entries: { id: string; campaignId: string }[], now = Date.now()): Relation[] {
	const at = new Date(now - 60 * 60 * 1000).toISOString();
	const has = (id: string, c: string) => entries.some((e) => e.id === id && e.campaignId === c);
	return RELATIONS.filter(([c, from, , to]) => has(from, c) && has(to, c)).map(([campaignId, fromId, label, toId, reverseLabel, tone, visibility], i) => ({
		id: `rel-seed-${i + 1}`,
		campaignId,
		fromId,
		toId,
		label,
		reverseLabel,
		tone,
		visibility,
		createdAt: at,
		updatedAt: at,
		updatedBy: 'u-ines'
	}));
}
