import { beforeEach, describe, expect, it, vi } from 'vitest';
import { doc } from '#lib/richtext';
import type { Campaign, Entry, LedgerData } from '#lib/types';

vi.mock('./store', async (orig) => {
	const real = await orig<typeof import('./store')>();
	let data: LedgerData;
	let gen = 0;
	return { ...real, db: () => data, generation: () => gen, mutate: (fn: (d: LedgerData) => unknown) => (gen++, fn(data)), changed: () => {}, __setData: (d: LedgerData) => ((data = d), gen++) };
});

import * as store from './store';
import { PUBLIC_VIEWER } from './access';
import { landingFor } from './auth/landing';
import { deleteEntry, restoreEntry, setPublished } from './entries';
import { defaultHomepage, resolveHomepage } from './homepage';
import { createSeed } from './seed';
import { isPublicFile, publicCampaign, publicNav, publicSettings } from './public-site';
import { entryDetail, listByKind, search } from './views';
import { propertyViews } from './properties';
import { load as entryLoad } from '../../routes/(public)/e/[key]/+page.server';
import { load as frontLoad } from '../../routes/(public)/+page.server';
import { load as searchLoad } from '../../routes/(public)/search/+page.server';
import { GET as media } from '../../routes/(public)/media/[file]/+server';

// A visitor who is not signed in reads what staff published and nothing else:
// not by guessing an address, not through search, links, counts or images.

const OPEN = 'a'.repeat(32) + '.png';
const SECRET = 'b'.repeat(32) + '.png';
const PRIVATE = 'c'.repeat(32) + '.png';
const FIELD = 'd'.repeat(32) + '.png';

let data: LedgerData;
let campaign: Campaign;
let pub: Entry;
let priv: Entry;
let gm: LedgerData['users'][number];

const statusOf = async (fn: () => unknown) => {
	try {
		await fn();
		return 200;
	} catch (e) {
		return (e as { status?: number }).status ?? 500;
	}
};
const open = (key: string) => entryLoad({ params: { key }, url: new URL(`http://x/e/${key}`) } as never) as Record<string, any>;

beforeEach(() => {
	data = createSeed();
	delete process.env.LEDGER_CAMPAIGN;
	(store as unknown as { __setData(d: LedgerData): void }).__setData(data);
	campaign = publicCampaign(data)!;
	gm = data.users.find((u) => u.id === 'u-ines')!;
	const shared = data.entries.filter((e) => e.worldId === campaign.worldId && (!e.campaignId || e.campaignId === campaign.id) && !e.deletedAt && e.visibility === 'members');
	pub = shared.find((e) => e.kind === 'character')!;
	const reader = campaign.members.find((m) => m.userId !== 'u-ines')!.userId;
	pub.character = { ...pub.character!, playerId: reader };
	priv = shared.find((e) => e.kind === 'location')!;
	priv.name = 'Zanzibarian Vault';
	priv.picture = PRIVATE;
	pub.picture = OPEN;
	pub.body = doc(`Openword text about [[${priv.id}|the Zanzibarian Vault]].\n\n:::secret\nHushword ![x](${SECRET})\n:::`);
	setPublished(campaign, gm, pub.id, true);
});

describe('the public site', () => {
	it('publishes nothing by itself, and shows only the name until staff switch more on', () => {
		setPublished(campaign, gm, pub.id, false);
		expect(publicSettings({ ...campaign, publicSite: undefined })).toEqual({ enabled: true, showTagline: false, showIntro: false, useHomepage: false });
		expect(frontLoad()).toMatchObject({ open: true, tagline: '', intro: '', home: null, groups: [] });
		expect(publicNav(data, campaign)).toEqual([]);
	});

	it('opens a published entry by its address, and answers 404 for private and unknown ones alike', async () => {
		expect(open(pub.slug).entry.ref.name).toBe(pub.name);
		expect(await statusOf(() => open(priv.slug))).toBe(404);
		expect(await statusOf(() => open(priv.id))).toBe(404);
		expect(await statusOf(() => open('no_such_entry'))).toBe(404);
	});

	it('never names a private entry or an account, or sends GM text', () => {
		const sent = JSON.stringify(open(pub.slug));
		const player = data.users.find((u) => u.id === pub.character!.playerId)!;
		for (const hidden of ['Zanzibarian', priv.id, priv.slug, 'Hushword', PRIVATE, SECRET, player.name, gm.name]) expect(sent).not.toContain(hidden);
		expect(sent).toContain('Openword');
		expect(sent).toContain(`/${OPEN}`.slice(1));
	});

	it('leaves private entries out of backlinks, lists, navigation and the front page', () => {
		priv.body = doc(`Mentions [[${pub.id}]].`);
		(store as unknown as { __setData(d: LedgerData): void }).__setData(data);
		expect(entryDetail(data, PUBLIC_VIEWER, campaign, pub.id)!.backlinks).toEqual([]);
		expect(listByKind(data, PUBLIC_VIEWER, campaign, 'location')).toEqual([]);
		expect(publicNav(data, campaign).map((n) => [n.kind, n.count])).toEqual([['character', 1]]);
		expect(JSON.stringify(frontLoad())).not.toContain('Zanzibarian');
	});

	it('searches only what a visitor can read, so a match gives nothing away', () => {
		const names = (q: string) => search(data, PUBLIC_VIEWER, campaign, q).map((h) => h.ref.id);
		expect(names('openword')).toEqual([pub.id]);
		expect(names('hushword')).toEqual([]);
		expect(names('zanzibarian')).toEqual([]);
		expect(names(data.users.find((u) => u.id === pub.character!.playerId)!.name)).toEqual([]);
		expect((searchLoad({ url: new URL('http://x/search?q=openword') } as never) as { hits: unknown[] }).hits).toHaveLength(1);
	});

	it('serves only images a visitor can see', async () => {
		data.properties.push({ ...data.properties[0], id: 'pr-x', worldId: pub.worldId, campaignId: pub.campaignId, entryId: pub.id, type: 'paragraph', visibility: 'gm', value: `![x](${FIELD})` });
		(store as unknown as { __setData(d: LedgerData): void }).__setData(data);
		expect(isPublicFile(data, campaign, OPEN)).toBe(true);
		for (const f of [SECRET, PRIVATE, FIELD, 'e'.repeat(32) + '.png']) {
			expect(isPublicFile(data, campaign, f)).toBe(false);
			expect(await statusOf(() => media({ params: { file: f }, url: new URL(`http://x/media/${f}`) } as never))).toBe(404);
		}
		setPublished(campaign, gm, pub.id, false);
		expect(isPublicFile(data, campaign, OPEN)).toBe(false);
	});

	it('leaves out a field that points at a private entry', () => {
		data.properties.push({ ...data.properties[0], id: 'pr-y', name: 'Hidden lair', worldId: pub.worldId, campaignId: pub.campaignId, entryId: pub.id, type: 'entry', visibility: 'members', value: priv.id });
		expect(JSON.stringify(propertyViews(data, PUBLIC_VIEWER, campaign, pub))).not.toContain('Hidden lair');
	});

	it('closes every entry when the public site is off', async () => {
		campaign.publicSite = { enabled: false, showTagline: true, showIntro: true, useHomepage: true };
		expect(await statusOf(() => open(pub.slug))).toBe(404);
		expect(await statusOf(() => searchLoad({ url: new URL('http://x/search?q=a') } as never))).toBe(404);
		expect(frontLoad()).toMatchObject({ open: false, tagline: '', intro: '', groups: [] });
		(store as unknown as { __setData(d: LedgerData): void }).__setData(data);
		expect(isPublicFile(data, campaign, OPEN)).toBe(false);
	});

	it('refuses to publish a GM-only entry, and takes one down when it becomes GM only or is deleted', async () => {
		priv.visibility = 'gm';
		expect(setPublished(campaign, gm, priv.id, true)).toMatch(/GM-only/);
		pub.visibility = 'gm';
		expect(await statusOf(() => open(pub.slug))).toBe(404);
		pub.visibility = 'members';
		deleteEntry(campaign, gm, pub.id);
		expect(await statusOf(() => open(pub.slug))).toBe(404);
		restoreEntry(campaign, gm, pub.id);
		expect(await statusOf(() => open(pub.slug))).toBe(404);
	});

	it('shows only homepage rows marked for it, without calendar or directory blocks', () => {
		const layout = structuredClone(defaultHomepage());
		expect(resolveHomepage(data, PUBLIC_VIEWER, campaign, layout).rows).toEqual([]);
		layout.rows.forEach((r) => (r.public = true));
		const types = JSON.stringify(resolveHomepage(data, PUBLIC_VIEWER, campaign, layout));
		for (const t of ['"type":"calendar"', '"type":"worldDirectory"', '"type":"upcomingEvents"', 'Zanzibarian', `/c/${campaign.slug}`]) expect(types).not.toContain(t);
	});
});

describe('where signing in leads', () => {
	const home = () => `/c/${campaign.slug}`;
	const player = () => data.users.find((u) => u.id === pub.character!.playerId)!;

	it('goes back to a page the account may open', () => {
		expect(landingFor(data, player(), `${home()}/e/${pub.slug}`)).toBe(`${home()}/e/${pub.slug}`);
		expect(landingFor(data, player(), `${home()}/search?q=a`)).toBe(`${home()}/search?q=a`);
		expect(landingFor(data, player(), '/account/two-factor')).toBe('/account/two-factor');
	});
	it('otherwise goes to the campaign', () => {
		const secret = data.entries.find((e) => e.visibility === 'gm' && e.worldId === campaign.worldId)!;
		expect(landingFor(data, player(), `${home()}/e/${secret.slug}`)).toBe(home());
		expect(landingFor(data, player(), `${home()}/configuration/users/roles`)).toBe(home());
		for (const n of ['', '/', '//evil.example', '/login', null]) expect(landingFor(data, player(), n)).toBe(home());
	});
});
