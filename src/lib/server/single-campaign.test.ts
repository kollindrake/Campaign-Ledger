import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Campaign, LedgerData, User } from '#lib/types';
import { canView } from './access';
import { createDirectory, DIR_CHILD_MAX, moveDirectory, readDirectoryForm, setArchived } from './directories';
import { folderOptions, sidebarTree, worldTree } from './directory';
import { createEntry, readEntryForm, updateEntry } from './entries';
import { createBlank, createInitial, demoMode, keepOneCampaign, primaryCampaign, servedCampaign } from './instance';
import { createSeed } from './seed';
import { GM_ROLE_ID } from './auth/roles-upgrade';
import * as store from './store';
import { validateLedger } from './db/validate';

// One deployment is one campaign: blank installs, demonstration mode, the
// Directory Manager's limits, the World sidebar and the directory selector.

let data: LedgerData;
let campaign: Campaign;
let gm: User;
let player: User;
const form = (o: Record<string, string | string[]>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
	return f;
};
const dirInput = (name: string, o: Record<string, string> = {}) => {
	const r = readDirectoryForm(form({ name, ...o }));
	if ('error' in r) throw new Error(r.error);
	return r;
};
const mkdir = (name: string, parentId: string | null = null, o: Record<string, string> = {}, isPrivate = false) => {
	const r = createDirectory(data, campaign.worldId, gm.id, parentId, dirInput(name, o), { private: isPrivate });
	if ('error' in r) throw new Error(r.error);
	return r;
};
const write = (name: string, fields: Record<string, string> = {}) => {
	const input = readEntryForm(data, gm, campaign, form({ kind: 'article', name, visibility: 'members', ...fields }));
	if ('error' in input) throw new Error(input.error);
	return createEntry(campaign, gm, input, data);
};

/** A blank ledger with a player added, as a GM would after inviting one. */
function blankWithPlayer(): LedgerData {
	const d = createBlank({ campaignName: 'The Hollow Coast', now: Date.parse('2026-12-02T00:00:00Z') });
	// what Game Master setup does on a blank install (see routes/setup)
	d.users.push({ id: 'u-admin', name: 'Game Master', handle: 'admin', accountType: 'standard_user', roleIds: [GM_ROLE_ID], status: 'active' });
	d.campaigns[0].members.push({ userId: 'u-admin', role: 'player' });
	d.users.push({ id: 'u-pat', name: 'Pat', handle: 'pat' });
	d.campaigns[0].members.push({ userId: 'u-pat', role: 'player' });
	return d;
}

beforeEach(() => {
	data = blankWithPlayer();
	store.__setData(data);
	campaign = data.campaigns[0];
	gm = data.users[0];
	player = data.users.find((u) => u.id === 'u-pat')!;
});
afterEach(() => store.__setData(null));

describe('a new installation', () => {
	it('starts with an empty knowledge base: one campaign, no accounts, nothing else', () => {
		const d = createBlank();
		expect(d.campaigns).toHaveLength(1);
		expect(d.worlds).toHaveLength(1);
		// no default accounts: the first Game Master is made on /setup
		expect(d.users).toHaveLength(0);
		expect(d.credentials).toHaveLength(0);
		expect(d.campaigns[0].members).toEqual([]);
		for (const key of ['directories', 'entries', 'templates', 'relationshipTypes', 'propertyKits', 'properties', 'relations', 'timelineEras', 'reminders'] as const)
			expect(d[key], key).toHaveLength(0);
		expect(d.campaigns[0].directory).toBeUndefined();
		expect(validateLedger(d)).toEqual([]);
	});

	it('takes its name from the environment, and the address from the name', () => {
		const d = createBlank({ campaignName: 'Salt & Iron' });
		expect(d.campaigns[0]).toMatchObject({ name: 'Salt & Iron', slug: 'salt-iron' });
		expect(d.worlds[0].name).toBe('Salt & Iron');
	});

	it('writes demo content only in demonstration mode, and only one campaign', () => {
		expect(demoMode({})).toBeNull();
		expect(demoMode({ LEDGER_DEMO: 'false' })).toBeNull();
		expect(demoMode({ LEDGER_DEMO: 'true' })).toBe('long-spring');
		expect(demoMode({ LEDGER_DEMO_SEED: 'true' })).toBe('long-spring');
		expect(demoMode({ LEDGER_DEMO: 'cinder-atlas' })).toBe('cinder-atlas');
		expect(createInitial({}).data.entries).toHaveLength(0);
		const demo = createInitial({ LEDGER_DEMO: 'ninefold-tide' }).data;
		expect(demo.campaigns.map((c) => c.slug)).toEqual(['ninefold-tide']);
		expect(new Set(demo.entries.map((e) => e.worldId))).toEqual(new Set([demo.campaigns[0].worldId]));
	});
});

describe('one campaign per deployment', () => {
	it('serves the first campaign, or the one LEDGER_CAMPAIGN names; the others are kept but not served', () => {
		const seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
		expect(primaryCampaign(seed, {})!.slug).toBe('long-spring');
		expect(primaryCampaign(seed, { LEDGER_CAMPAIGN: 'cinder-atlas' })!.slug).toBe('cinder-atlas');
		expect(primaryCampaign(seed, { LEDGER_CAMPAIGN: 'nope' })!.slug).toBe('long-spring');
		store.__setData(seed);
		expect(servedCampaign(seed, 'long-spring')).toBeTruthy();
		expect(servedCampaign(seed, 'ninefold-tide')).toBeUndefined();
		expect(seed.campaigns).toHaveLength(4); // nothing deleted
	});

	it('splits a campaign out of an older multi-campaign ledger without dangling rows', () => {
		const seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
		const tide = keepOneCampaign(seed, 'ninefold-tide')!;
		const c = tide.campaigns[0];
		expect(tide.campaigns).toHaveLength(1);
		expect(tide.worlds.map((w) => w.id)).toEqual([c.worldId]);
		const all = (seed.entries.filter((e) => e.worldId === c.worldId).map((e) => e.id)).sort();
		expect(tide.entries.map((e) => e.id).sort()).toEqual(all);
		expect(tide.relations.length).toBe(seed.relations.filter((r) => r.worldId === c.worldId).length);
		expect(tide.users.every((u) => c.members.some((m) => m.userId === u.id))).toBe(true);
		expect(validateLedger(tide)).toEqual([]);
		expect(keepOneCampaign(seed, 'missing')).toBeNull();
	});
});

describe('Directory Manager limits', () => {
	it('allows six top-level directories and six inside each, then refuses more', () => {
		const roots = Array.from({ length: DIR_CHILD_MAX }, (_, i) => mkdir(`Root ${i + 1}`));
		expect(createDirectory(data, campaign.worldId, gm.id, null, dirInput('Seventh'))).toHaveProperty('error');
		for (let i = 0; i < DIR_CHILD_MAX; i++) mkdir(`Child ${i + 1}`, roots[0].id);
		expect(createDirectory(data, campaign.worldId, gm.id, roots[0].id, dirInput('Too many'))).toHaveProperty('error');
		// nested levels follow the same rule
		const deep = mkdir('Deep', roots[1].id);
		for (let i = 0; i < DIR_CHILD_MAX; i++) mkdir(`Deeper ${i + 1}`, deep.id);
		expect(createDirectory(data, campaign.worldId, gm.id, deep.id, dirInput('Deepest'))).toHaveProperty('error');
	});

	it('refuses moves into a full directory, loops, and moves into a descendant', () => {
		const a = mkdir('A');
		const b = mkdir('B');
		for (let i = 0; i < DIR_CHILD_MAX; i++) mkdir(`A${i}`, a.id);
		const inner = mkdir('Inner', b.id);
		expect(moveDirectory(data, b.id, gm, a.id)).toHaveProperty('error'); // A is full
		expect(moveDirectory(data, b.id, gm, inner.id)).toHaveProperty('error'); // into its own child
		expect(moveDirectory(data, b.id, gm, b.id)).toHaveProperty('error'); // into itself
		expect(data.directories.find((d) => d.id === b.id)!.parentId).toBeNull();
	});

	it('always allows reordering inside a full level, and keeps the order', () => {
		const roots = Array.from({ length: DIR_CHILD_MAX }, (_, i) => mkdir(`R${i}`));
		const last = roots.at(-1)!;
		expect('error' in moveDirectory(data, last.id, gm, null, roots[0].id)).toBe(false);
		expect(sidebarTree(data, gm, campaign).folders.map((f) => f.name)).toEqual(['R5', 'R0', 'R1', 'R2', 'R3', 'R4']);
	});

	it('frees a place when a directory is archived, and refuses to restore into a full level', () => {
		const roots = Array.from({ length: DIR_CHILD_MAX }, (_, i) => mkdir(`R${i}`));
		expect(setArchived(roots[0].id, gm.id, true, data)).toBe(true);
		mkdir('Newcomer');
		expect(setArchived(roots[0].id, gm.id, false, data)).toHaveProperty('error');
	});

	it('keeps directories an older ledger already has beyond the limit, but adds no more there', () => {
		const seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
		store.__setData(seed);
		const w = 'w-ninefold-tide';
		const roots = seed.directories.filter((d) => d.worldId === w && !d.parentId);
		expect(roots.length).toBeGreaterThan(DIR_CHILD_MAX);
		const r = createDirectory(seed, w, 'u-ines', null, dirInput('One more'));
		expect(r).toHaveProperty('error');
		expect(seed.directories.filter((d) => d.worldId === w && !d.parentId)).toHaveLength(roots.length);
		// reordering what is there still works
		expect('error' in moveDirectory(seed, roots.at(-1)!.id, seed.users.find((u) => u.id === 'u-ines')!, null, roots[0].id)).toBe(false);
	});
});

describe('the World sidebar', () => {
	it('starts empty, and shows only what the Directory Manager holds', () => {
		expect(sidebarTree(data, gm, campaign)).toEqual({ folders: [], loose: [] });
		const people = mkdir('People', null, { icon: 'user' });
		expect(sidebarTree(data, gm, campaign).folders).toMatchObject([{ id: people.id, name: 'People', icon: 'user', children: [], entries: [] }]);
	});

	it('lists sub-directories before entries, entries A to Z, and unfiled entries at the World root', () => {
		const places = mkdir('Places');
		const isles = mkdir('Isles', places.id);
		write('zephyr Point', { directoryId: places.id });
		write('Anchorage', { directoryId: places.id });
		write('brine Steps', { directoryId: places.id });
		write('Loose note');
		write('Session one', { kind: 'session', number: '1', playedOn: '2026-12-01' });
		const tree = sidebarTree(data, gm, campaign);
		const p = tree.folders[0];
		expect(p.children.map((c) => c.id)).toEqual([isles.id]);
		expect(p.entries.map((e) => e.name)).toEqual(['Anchorage', 'brine Steps', 'zephyr Point']);
		// sessions have their own group, so an unfiled one is not repeated in the World
		expect(tree.loose.map((e) => e.name)).toEqual(['Loose note']);
	});

	it('hides private directories and everything inside them from players', () => {
		const secrets = mkdir('Secrets', null, {}, true);
		const vault = mkdir('Vault', secrets.id);
		const open = write('Open letter', { directoryId: vault.id });
		expect(sidebarTree(data, player, campaign).folders).toEqual([]);
		expect(canView(player, campaign, open)).toBe(false);
		expect(sidebarTree(data, gm, campaign).folders[0].gmOnly).toBe(true);
		expect(folderOptions(data, player, campaign)).toEqual([]);
		expect(worldTree(data, player, campaign)).toEqual([]);
	});
});

describe('the directory selector', () => {
	it('shows every directory with its full path', () => {
		const a = mkdir('Places');
		mkdir('Harbours', a.id);
		expect(folderOptions(data, gm, campaign).map((o) => o.path)).toEqual(['Places', 'Places / Harbours']);
	});

	it('puts any kind of entry in any directory, and leaves it unfiled when asked', () => {
		const lore = mkdir('Lore', null, { defaultKind: 'article' });
		const s = write('Session two', { kind: 'session', number: '2', playedOn: '2026-12-02', directoryId: lore.id });
		expect(s.directoryId).toBe(lore.id);
		const c = write('Captain Ressa', { kind: 'character', directoryId: '' });
		expect(c.directoryId).toBeNull();
	});

	it('moves an entry without changing its id, links, relations, properties or bookmarks, and re-checks who may see it', () => {
		const open = mkdir('Open');
		const hidden = mkdir('Hidden', null, {}, true);
		const a = write('Mira', { directoryId: open.id });
		const b = write('The Quay', { directoryId: open.id, body: `Mira waits at [[Mira]].` });
		data.relations.push({ id: 'r-1', worldId: campaign.worldId, campaignId: null, fromId: a.id, toId: b.id, label: 'waits at', reverseLabel: '', visibility: 'members', typeId: null, note: '', fields: {}, createdAt: '', updatedAt: '', updatedBy: gm.id } as never);
		data.bookmarks.push({ userId: player.id, campaignId: campaign.id, entryId: a.id, createdAt: '' });
		expect(canView(player, campaign, a)).toBe(true);

		const input = readEntryForm(data, gm, campaign, form({ name: 'Mira', summary: '', visibility: 'members', directoryId: hidden.id }), a);
		if ('error' in input) throw new Error(input.error);
		const moved = updateEntry(campaign, gm, a.id, input);
		expect(moved.id).toBe(a.id);
		expect(moved.slug).toBe(a.slug);
		expect(moved.directoryId).toBe(hidden.id);
		expect(JSON.stringify(data.entries.find((e) => e.id === b.id)!.body)).toContain(a.id);
		expect(data.relations.find((r) => r.id === 'r-1')).toMatchObject({ fromId: a.id, toId: b.id });
		expect(data.bookmarks.some((x) => x.entryId === a.id)).toBe(true);
		// inside a private directory now: players lose it at once
		expect(canView(player, campaign, data.entries.find((e) => e.id === a.id)!)).toBe(false);
	});

	it('refuses an archived directory or one from elsewhere', () => {
		const old = mkdir('Old');
		setArchived(old.id, gm.id, true, data);
		const r = readEntryForm(data, gm, campaign, form({ kind: 'article', name: 'X', directoryId: old.id }));
		expect(r).toHaveProperty('error');
		expect(readEntryForm(data, gm, campaign, form({ kind: 'article', name: 'X', directoryId: 'd-nowhere' }))).toHaveProperty('error');
	});
});

describe('persistence', () => {
	let dir: string;
	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-'));
		vi.stubEnv('LEDGER_DATA', path.join(dir, 'ledger.json'));
		vi.stubEnv('LEDGER_DEMO', '');
		vi.stubEnv('LEDGER_DEMO_SEED', '');
		vi.resetModules();
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.resetModules();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('a new JSON-file install is blank, and directories survive a restart', async () => {
		const s = await import('./store');
		const dirs = await import('./directories');
		const d = s.db();
		expect(d.entries).toHaveLength(0);
		expect(d.campaigns).toHaveLength(1);
		const c = d.campaigns[0];
		const r = dirs.createDirectory(d, c.worldId, 'u-admin', null, dirInput('Kept'));
		expect('error' in r).toBe(false);
		s.__reload();
		expect(s.db().directories.map((x) => x.name)).toEqual(['Kept']);
	});
});
