import { beforeEach, describe, expect, it } from 'vitest';
import { dateFor } from '#lib/calendar';
import { canView, campaignsFor, gmNoteFor } from './access';
import { createSeed } from './seed';
import { activity, calendarViews, entryDetail, renderDoc, search } from './views';
import type { LedgerData } from '#lib/types';

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const camp = (slug: string) => data.campaigns.find((c) => c.slug === slug)!;

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
});

describe('visibility predicate', () => {
	it('hides GM-only entries from players and shows them to the GM', () => {
		const vault = data.entries.find((e) => e.id === 'nt-vault')!;
		expect(canView(user('u-ines'), camp('ninefold-tide'), vault)).toBe(true);
		expect(canView(user('u-dana'), camp('ninefold-tide'), vault)).toBe(false);
	});
	it('treats non-members and other campaigns as not found', () => {
		const mags = data.entries.find((e) => e.id === 'nt-mags')!;
		expect(canView(user('u-sam'), camp('ninefold-tide'), mags)).toBe(false);
		expect(canView(user('u-ines'), camp('glass-prairie'), mags)).toBe(false);
		expect(campaignsFor(data, user('u-sam')).map((c) => c.slug)).toEqual(['glass-prairie']);
	});
	it('hides deleted entries', () => {
		const mags = data.entries.find((e) => e.id === 'nt-mags')!;
		mags.deletedAt = '2026-11-30T00:00:00Z';
		expect(canView(user('u-ines'), camp('ninefold-tide'), mags)).toBe(false);
	});
	it('reads GM notes only for the GM', () => {
		const c = camp('ninefold-tide');
		const mags = data.entries.find((e) => e.id === 'nt-mags')!;
		expect(gmNoteFor(data, user('u-ines'), c, mags)).toMatch(/Admiralty/);
		expect(gmNoteFor(data, user('u-dana'), c, mags)).toBeNull();
		expect(entryDetail(data, user('u-dana'), c, 'nt-mags')!.gmNote).toBeNull();
	});
	it('strips the id from references a viewer cannot see', () => {
		const c = camp('ninefold-tide');
		const shoals = data.entries.find((e) => e.id === 'nt-shoals')!;
		const asPlayer = renderDoc(data, user('u-dana'), c, shoals.body).flat();
		expect(asPlayer.some((s) => s.t === 'hidden')).toBe(true);
		expect(JSON.stringify(asPlayer)).not.toContain('nt-vault');
		const asGm = renderDoc(data, user('u-ines'), c, shoals.body).flat();
		expect(asGm.some((s) => s.t === 'link' && s.ref.id === 'nt-vault')).toBe(true);
	});
});

describe('search', () => {
	it('finds a character by player name', () => {
		const hits = search(data, user('u-ines'), camp('glass-prairie'), 'priya');
		expect(hits[0].ref.name).toBe('Rook');
		expect(hits[0].matched).toBe('player');
	});
	it('stays inside the campaign', () => {
		expect(search(data, user('u-ines'), camp('glass-prairie'), 'mags')).toEqual([]);
		expect(search(data, user('u-ines'), camp('glass-prairie'), 'compact')).toEqual([]);
	});
	it('respects visibility', () => {
		expect(search(data, user('u-ines'), camp('ninefold-tide'), 'drowned vault')).toHaveLength(1);
		expect(search(data, user('u-dana'), camp('ninefold-tide'), 'drowned vault')).toEqual([]);
		expect(search(data, user('u-dana'), camp('glass-prairie'), 'kessler')).toEqual([]);
	});
});

describe('activity', () => {
	it('links a recent edit to the featured story and hides GM-only edits from players', () => {
		const c = camp('long-spring');
		const gm = activity(data, user('u-ines'), c);
		expect(gm[0].ref.id).toBe('ls-rail');
		expect(gm[0].relatesToFeature).toBe(true);
		expect(gm.some((r) => r.ref.id === 'ls-forgery')).toBe(true);
		expect(activity(data, user('u-mira'), c).some((r) => r.ref.id === 'ls-forgery')).toBe(false);
	});
});

describe('calendars', () => {
	it('describes the same campaign day in both calendars', () => {
		const c = camp('ninefold-tide');
		const [harbor, temple] = calendarViews(data, user('u-ines'), c);
		expect(harbor.today.label).toBe('11 Brinefall 1207 H.R.');
		expect(temple.today.label).toBe('21st of Ember, Bell-year 89');
		const shared = (v: typeof harbor) => v.upcoming.find((r) => r.shared)!;
		expect(shared(harbor).ref.id).toBe('nt-ev-bell');
		expect(shared(temple).ref.id).toBe('nt-ev-bell');
		expect(shared(harbor).relative).toBe(shared(temple).relative);
	});
	it('wraps months and years', () => {
		const cal = data.entries.find((e) => e.id === 'nt-cal-harbor')!.calendar!;
		expect(dateFor(cal, -140).label).toBe('1 Thawmonth 1195 H.R.');
		expect(dateFor(cal, 219).label).toBe('30 Deepdark 1195 H.R.');
		expect(dateFor(cal, 220).label).toBe('1 Thawmonth 1196 H.R.');
	});
	it('hides GM-only events from players', () => {
		const c = camp('ninefold-tide');
		const [harbor] = calendarViews(data, user('u-dana'), c, 10);
		expect(harbor.upcoming.some((r) => r.ref.id === 'nt-ev-handoff')).toBe(false);
	});
});

describe('data migration v3 -> v4', () => {
	it('keeps every campaign, account and bookmark and adds empty theme storage', async () => {
		const { migrate, CURRENT_VERSION } = await import('./migrations');
		const { publishedTheme } = await import('./themes');
		const { defaultTheme } = await import('#lib/theme');
		const v4 = createSeed(Date.parse('2026-12-01T00:00:00Z'));
		const { themes: _, ...rest } = v4;
		const v3 = { ...structuredClone(rest), version: 3, bookmarks: [{ userId: 'u-dana', campaignId: 'c-glass-prairie', entryId: 'gp-rook', createdAt: '2026-11-01T00:00:00Z' }] };
		const out = migrate(v3 as never)!;
		expect(out.from).toBe(3);
		expect(out.data.version).toBe(CURRENT_VERSION);
		expect(out.data.campaigns).toEqual(v3.campaigns);
		expect(out.data.users).toEqual(v3.users);
		expect(out.data.bookmarks).toEqual(v3.bookmarks);
		expect(out.data.themes).toEqual([]);
		// no stored theme = the Ledger default, which renders like before
		expect(publishedTheme(out.data, 'c-glass-prairie')).toEqual(defaultTheme());
	});
	it('refuses data from a newer build instead of overwriting it', async () => {
		const { migrate } = await import('./migrations');
		expect(() => migrate({ version: 99 } as never)).toThrow(/newer/);
	});
});
