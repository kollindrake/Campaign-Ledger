import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Campaign, LedgerData, User } from '#lib/types';
import { canView, canViewDirectory, canViewRelation, inScope, visibleEntries } from './access';
import { createDirectory, deleteDirectory, directoryBySlug, directoryTreeOf, moveDirectory, readDirectoryForm, setArchived, updateDirectory } from './directories';
import { createEntry, readEntryForm } from './entries';
import { createWorldPage, pageBySlug, readWorldPageForm, updatePagePlacement } from './pages';
import { relationsFor } from './relations';
import { createSeed } from './seed';
import * as store from './store';
import { search } from './views';
import { withPlayerPreview } from './view-mode';
import { migrate } from './migrations';
import { toV7 } from './legacy.test-helper';
import { validateLedger } from './db/validate';
import { canViewInWorld, visibleInWorld, worldRole, worldsFor } from './worlds';

// Worlds (data version 8): the upgrade, world/campaign scope, isolation
// between worlds and between campaigns of one world, directories, slugs.

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const camp = (slug: string) => data.campaigns.find((c) => c.slug === slug)!;
const world = (id: string) => data.worlds.find((w) => w.id === id)!;
const entry = (id: string) => data.entries.find((e) => e.id === id)!;
const form = (o: Record<string, string | string[]>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
	return f;
};

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	store.__setData(data);
});
afterEach(() => store.__setData(null));

/** A second campaign in the Ninefold Tide world, with its own GM and player. */
function secondCampaign(): Campaign {
	const tide = camp('ninefold-tide');
	const c: Campaign = {
		...structuredClone(tide),
		id: 'c-tide-two',
		slug: 'tide-two',
		name: 'Tide, second table',
		members: [
			{ userId: 'u-mira', role: 'gm' },
			{ userId: 'u-lee', role: 'player' }
		]
	};
	store.mutate((d) => d.campaigns.push(c));
	return c;
}

describe('upgrade to version 8', () => {
	it('gives every campaign its own world and keeps every id', () => {
		expect(data.worlds.length).toBe(data.campaigns.length);
		for (const c of data.campaigns) expect(world(c.worldId).slug).toBe(c.slug);
		const tide = world('w-ninefold-tide');
		expect(tide.members.find((m) => m.userId === 'u-ines')?.role).toBe('owner');
		expect(validateLedger(data)).toEqual([]);
	});

	it('shares lore with the world and keeps sessions and player characters in the campaign', () => {
		for (const e of data.entries) {
			const pc = e.kind === 'character' && e.character?.role === 'pc';
			if (e.kind === 'session' || pc) expect(e.campaignId).not.toBeNull();
			else expect(e.campaignId).toBeNull();
		}
		// a relation touching a session stays with that session's campaign
		const withSession = data.relations.filter((r) => [r.fromId, r.toId].some((id) => entry(id).campaignId));
		for (const r of withSession) expect(r.campaignId).not.toBeNull();
	});

	it('gives pages unique slugs and a directory per kind', () => {
		for (const w of data.worlds) {
			const slugs = data.entries.filter((e) => e.worldId === w.id).map((e) => e.slug);
			expect(new Set(slugs).size).toBe(slugs.length);
		}
		expect(entry('nt-sabine').slug).toBe('sabine_okoro_lisle');
		const dir = data.directories.find((d) => d.id === entry('nt-quay').directoryId)!;
		expect([dir.name, dir.defaultKind]).toEqual(['Locations', 'location']);
	});

	it('loses nothing: stripping the world fields gives back the version 7 data', () => {
		const v7 = toV7(createSeed(Date.parse('2026-12-01T00:00:00Z')));
		const up = migrate(structuredClone(v7) as never)!;
		expect(up.from).toBe(7);
		expect(toV7(up.data)).toEqual(v7);
	});

	it('changes nothing a viewer sees in a campaign', () => {
		const v7 = toV7(data) as unknown as LedgerData;
		for (const c of data.campaigns)
			for (const u of data.users) {
				const before = (v7.entries as { id: string; campaignId: string; visibility: string; deletedAt?: string | null }[]).filter(
					(e) => e.campaignId === c.id && !e.deletedAt && c.members.some((m) => m.userId === u.id && (m.role === 'gm' || e.visibility === 'members'))
				);
				expect(visibleEntries(data, u, c).map((e) => e.id).sort()).toEqual(before.map((e) => e.id).sort());
			}
	});
});

describe('campaigns sharing a world', () => {
	it('share world pages and keep their own sessions', () => {
		const two = secondCampaign();
		const lee = user('u-lee');
		const tide = camp('ninefold-tide');
		const lore = entry('nt-quay');
		const session = data.entries.find((e) => e.campaignId === tide.id && e.kind === 'session')!;
		expect(canView(lee, two, lore)).toBe(true);
		expect(canView(lee, two, session)).toBe(false);
		expect(canView(user('u-mira'), two, session)).toBe(false); // the other table's GM too
		expect(search(data, lee, two, session.name).some((h) => h.ref.id === session.id)).toBe(false);
		// relations: world-level ones are shared, campaign ones stay home
		const shared = relationsFor(data, lee, two).map((r) => r.id);
		for (const r of data.relations.filter((x) => x.worldId === tide.worldId)) {
			if (r.campaignId === tide.id) expect(shared).not.toContain(r.id);
		}
		expect(data.relations.some((r) => r.campaignId === null && canViewRelation(data, lee, two, r))).toBe(true);
	});

	it('creates new lore for the world and new sessions for the campaign', () => {
		const two = secondCampaign();
		const mira = user('u-mira');
		const npc = readEntryForm(data, mira, two, form({ kind: 'character', name: 'Harbour pilot', role: 'npc', visibility: 'members' }));
		const log = readEntryForm(data, mira, two, form({ kind: 'session', name: 'Second table, night one', number: '1', playedOn: '2026-12-01', visibility: 'members' }));
		if ('error' in npc || 'error' in log) throw new Error('form');
		const a = createEntry(two, mira, npc);
		const b = createEntry(two, mira, log);
		expect([a.worldId, a.campaignId]).toEqual([two.worldId, null]);
		expect(b.campaignId).toBe(two.id);
		expect(canView(user('u-ines'), camp('ninefold-tide'), a)).toBe(true);
		expect(canView(user('u-ines'), camp('ninefold-tide'), b)).toBe(false);
		expect(a.directoryId).toBe(entry('nt-sabine').directoryId);
		// "This campaign only" keeps an NPC at home
		const own = readEntryForm(data, mira, two, form({ kind: 'character', name: 'Secret pilot', role: 'npc', visibility: 'members', scope: 'campaign' }));
		if ('error' in own) throw new Error('form');
		expect(createEntry(two, mira, own).campaignId).toBe(two.id);
	});

	it('refuses to move a page into one campaign while it is connected to another', () => {
		const two = secondCampaign();
		const tide = camp('ninefold-tide');
		const r = data.relations.find((x) => x.campaignId === tide.id && (entry(x.fromId).campaignId === null || entry(x.toId).campaignId === null))!;
		const worldEnd = [r.fromId, r.toId].find((id) => entry(id).campaignId === null)!;
		const res = updatePagePlacement(data, 'u-ines', worldEnd, { scope: { campaignId: two.id } });
		expect(res).toHaveProperty('error');
		// moving it into its own campaign is fine, and its connections follow
		const ok = updatePagePlacement(data, 'u-ines', worldEnd, { scope: { campaignId: tide.id } });
		expect('error' in ok).toBe(false);
		for (const x of data.relations.filter((y) => y.fromId === worldEnd || y.toId === worldEnd)) expect(x.campaignId).toBe(tide.id);
	});
});

describe('isolation between worlds', () => {
	it('never shows one world’s pages in another world', () => {
		const ines = user('u-ines');
		const lsWorld = world(camp('long-spring').worldId);
		const tidePage = entry('nt-quay');
		for (const c of data.campaigns.filter((x) => x.worldId !== tidePage.worldId)) expect(canView(ines, c, tidePage)).toBe(false);
		expect(canViewInWorld(data, ines, lsWorld, tidePage)).toBe(false);
		expect(pageBySlug(data, lsWorld.id, tidePage.slug)).toBeNull();
		expect(inScope(tidePage, camp('long-spring'))).toBe(false);
	});

	it('derives world roles from campaigns and hides worlds from outsiders', () => {
		const gp = world(camp('glass-prairie').worldId);
		const dana = user('u-dana'); // a Glass Prairie player
		expect(worldRole(data, gp, dana)).toBe('member');
		expect(worldRole(data, gp, user('u-ines'))).toBe('gm');
		expect(worldRole(data, gp, { ...user('u-ines'), accountType: 'master_user' })).toBe('owner');
		const outsider = data.users.find((u) => !data.campaigns.some((c) => c.worldId === gp.id && c.members.some((m) => m.userId === u.id)))!;
		expect(worldRole(data, gp, outsider)).toBeNull();
		expect(worldsFor(data, outsider).some((w) => w.id === gp.id)).toBe(false);
		expect(visibleInWorld(data, outsider, gp)).toEqual([]);
	});

	it('shows players only shared pages, and GMs everything, on the world pages', () => {
		const tide = world('w-ninefold-tide');
		const player = user(camp('ninefold-tide').members.find((m) => m.role === 'player')!.userId);
		const vault = entry('nt-vault');
		expect(vault.visibility).toBe('gm');
		expect(canViewInWorld(data, player, tide, vault)).toBe(false);
		expect(canViewInWorld(data, user('u-ines'), tide, vault)).toBe(true);
		// Player preview in any of the world's campaigns reads the world as a player
		expect(withPlayerPreview([camp('ninefold-tide').id], () => worldRole(data, tide, user('u-ines')))).toBe('member');
	});
});

describe('directories', () => {
	const W = 'w-ninefold-tide';
	const input = (o: Record<string, string> = {}) => {
		const r = readDirectoryForm(form({ name: 'Lore', ...o }));
		if ('error' in r) throw new Error(r.error);
		return r;
	};
	// The upgraded demo world has seven top-level directories (more than the
	// limit of six, from before it). Archive three to make room to add some.
	beforeEach(() => {
		for (const d of data.directories) if (d.worldId === W && !d.parentId && ['Calendars', 'Events', 'Timelines'].includes(d.name)) d.archivedAt = '2026-12-01T00:00:00Z';
	});
	const dir = (name: string, parentId: string | null = null, o: Record<string, string> = {}, isPrivate = false) => {
		const r = createDirectory(data, W, 'u-ines', parentId, input({ name, ...o }), { private: isPrivate });
		if ('error' in r) throw new Error(r.error);
		return r;
	};

	it('nest, move and refuse to move inside themselves', () => {
		const a = dir('Archipelago');
		const b = dir('Islands', a.id);
		const c = dir('Reefs', b.id);
		expect(moveDirectory(data, a.id, user('u-ines'), c.id)).toHaveProperty('error');
		expect(moveDirectory(data, a.id, user('u-ines'), a.id)).toHaveProperty('error');
		const other = data.directories.find((d) => d.worldId !== W)!;
		expect(moveDirectory(data, c.id, user('u-ines'), other.id)).toHaveProperty('error');
		expect('error' in moveDirectory(data, c.id, user('u-ines'), null)).toBe(false);
		expect(data.directories.find((d) => d.id === c.id)!.parentId).toBeNull();
	});

	it('keep page identity, links and relations when renamed or moved', () => {
		const quay = entry('nt-quay');
		const before = { id: quay.id, slug: quay.slug, relations: data.relations.filter((r) => r.fromId === quay.id || r.toId === quay.id).length };
		const d = data.directories.find((x) => x.id === quay.directoryId)!;
		const parent = dir('Places');
		updateDirectory(data, d.id, 'u-ines', { ...input({ name: 'Harbours', slug: 'harbours' }) });
		moveDirectory(data, d.id, user('u-ines'), parent.id);
		expect([quay.id, quay.slug]).toEqual([before.id, before.slug]);
		expect(data.relations.filter((r) => r.fromId === quay.id || r.toId === quay.id).length).toBe(before.relations);
		// the old directory address still resolves
		expect(directoryBySlug(data, W, 'locations')).toMatchObject({ redirected: true, dir: { id: d.id } });
		expect(directoryBySlug(data, W, 'harbours')).toMatchObject({ redirected: false });
	});

	it('hide everything below a private or archived directory from players', () => {
		const tide = camp('ninefold-tide');
		const player = user(tide.members.find((m) => m.role === 'player')!.userId);
		const quay = entry('nt-quay');
		expect(quay.visibility).toBe('members');
		const secret = dir('Restricted', null, {}, true);
		const inner = dir('Inner', secret.id);
		updatePagePlacement(data, 'u-ines', quay.id, { directoryId: inner.id });
		expect(canView(player, tide, quay)).toBe(false);
		expect(canView(user('u-ines'), tide, quay)).toBe(true);
		const tree = directoryTreeOf(data, W, visibleEntries(data, player, tide), { open: new Set(data.directories.filter((d) => canViewDirectory(player, tide, d.id)).map((d) => d.id)) }).tree;
		expect(tree.some((n) => n.id === secret.id)).toBe(false);

		// archive instead of private: same effect, undone by restoring
		const open = dir('Open shelf');
		updatePagePlacement(data, 'u-ines', quay.id, { directoryId: open.id });
		expect(canView(player, tide, quay)).toBe(true);
		setArchived(open.id, 'u-ines', true);
		expect(canView(player, tide, quay)).toBe(false);
		setArchived(open.id, 'u-ines', false);
		expect(canView(player, tide, quay)).toBe(true);
	});

	it('delete only when empty', () => {
		const a = dir('Temp');
		const b = dir('Temp child', a.id);
		expect(deleteDirectory(data, a.id)).toHaveProperty('error');
		expect(deleteDirectory(data, b.id)).toBe(true);
		expect(deleteDirectory(data, a.id)).toBe(true);
		const used = data.directories.find((d) => d.id === entry('nt-quay').directoryId)!;
		expect(deleteDirectory(data, used.id)).toHaveProperty('error');
	});
});

describe('page addresses and parents', () => {
	const W = 'w-ninefold-tide';
	it('redirect old slugs, and give a reused slug to the new page', () => {
		const quay = entry('nt-quay');
		const old = quay.slug;
		expect('error' in updatePagePlacement(data, 'u-ines', quay.id, { slug: 'the-quay' })).toBe(false); // tidied to the_quay
		expect(pageBySlug(data, W, old)).toMatchObject({ redirected: true, page: { id: quay.id } });
		expect(pageBySlug(data, W, 'the_quay')).toMatchObject({ redirected: false });
		// another page takes the old slug: the live page wins and the redirect goes
		const sabine = entry('nt-sabine');
		updatePagePlacement(data, 'u-ines', sabine.id, { slug: old });
		expect(pageBySlug(data, W, old)).toMatchObject({ redirected: false, page: { id: sabine.id } });
		expect(data.slugRedirects.some((r) => r.slug === old && r.targetId === quay.id)).toBe(false);
		// taken and malformed slugs are refused
		expect(updatePagePlacement(data, 'u-ines', quay.id, { slug: old })).toHaveProperty('error');
		expect(updatePagePlacement(data, 'u-ines', quay.id, { slug: '!!!' })).toHaveProperty('error');
	});

	it('nest pages, refuse loops, and hide children of GM-only pages from players', () => {
		const tide = camp('ninefold-tide');
		const player = user(tide.members.find((m) => m.role === 'player')!.userId);
		const [a, b] = [entry('nt-quay'), entry('nt-sabine')];
		expect('error' in updatePagePlacement(data, 'u-ines', b.id, { parentId: a.id })).toBe(false);
		expect(updatePagePlacement(data, 'u-ines', a.id, { parentId: b.id })).toHaveProperty('error');
		expect(updatePagePlacement(data, 'u-ines', a.id, { parentId: a.id })).toHaveProperty('error');
		expect(updatePagePlacement(data, 'u-ines', a.id, { parentId: entry('ls-varga').id })).toHaveProperty('error');
		expect(canView(player, tide, b)).toBe(true);
		store.mutate(() => (a.visibility = 'gm'));
		expect(canView(player, tide, b)).toBe(false);
	});

	it('create pages from world administration', () => {
		const w = world(W);
		const input = readWorldPageForm(data, w, form({ name: 'The Drowned Bell', kind: 'location', scope: 'world', visibility: 'members' }));
		if ('error' in input) throw new Error(input.error);
		const p = createWorldPage(data, w, 'u-ines', input);
		expect([p.worldId, p.campaignId, p.slug]).toEqual([W, null, 'drowned_bell']);
		expect(data.directories.find((d) => d.id === p.directoryId)?.defaultKind).toBe('location');
		expect(readWorldPageForm(data, w, form({ name: 'x', kind: 'article', scope: camp('long-spring').id }))).toHaveProperty('error');
		expect(readWorldPageForm(data, w, form({ name: 'x', kind: 'session' }))).toHaveProperty('error');
		expect(validateLedger(data)).toEqual([]);
	});
});

describe('validation', () => {
	it('reports a campaign in the wrong world and a directory loop', () => {
		const e = data.entries.find((x) => x.campaignId)!;
		e.campaignId = data.campaigns.find((c) => c.worldId !== e.worldId)!.id;
		const [a, b] = data.directories.filter((d) => d.worldId === data.worlds[0].id);
		a.parentId = b.id;
		b.parentId = a.id;
		const problems = validateLedger(data).map((i) => i.problem).join('\n');
		expect(problems).toMatch(/belongs to another world/);
		expect(problems).toMatch(/inside itself/);
	});
});

// keep the type import used
export type { User };
