import { beforeEach, describe, expect, it } from 'vitest';
import { dateFor } from '#lib/calendar';
import { canView, campaignsFor, gmNoteFor } from './access';
import { createSeed } from './seed';
import { doc } from '#lib/richtext';
import { activity, calendarViews, entryDetail, lastSession, renderDoc, search, segmentsOf } from './views';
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
		expect(campaignsFor(data, user('u-sam')).map((c) => c.slug)).toEqual(['glass-prairie', 'cinder-atlas']);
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
		const asPlayer = segmentsOf(renderDoc(data, user('u-dana'), c, shoals.body));
		expect(asPlayer.some((s) => s.t === 'hidden')).toBe(true);
		expect(JSON.stringify(asPlayer)).not.toContain('nt-vault');
		const asGm = segmentsOf(renderDoc(data, user('u-ines'), c, shoals.body));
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

describe('data migrations', () => {
	it('keeps every campaign, account and bookmark and adds empty theme storage', async () => {
		const { migrate, CURRENT_VERSION } = await import('./migrations');
		const { publishedTheme } = await import('./themes');
		const { defaultTheme } = await import('#lib/theme');
		const { toV7 } = await import('./legacy.test-helper');
		const v4 = toV7(createSeed(Date.parse('2026-12-01T00:00:00Z'))) as unknown as LedgerData;
		const { themes: _, ...rest } = v4;
		const v3 = { ...structuredClone(rest), version: 3, bookmarks: [{ userId: 'u-dana', campaignId: 'c-glass-prairie', entryId: 'gp-rook', createdAt: '2026-11-01T00:00:00Z' }] };
		const full = migrate(v3 as never)!;
		expect(full.from).toBe(3);
		expect(full.data.version).toBe(CURRENT_VERSION);
		expect(full.data.worlds.length).toBe(v3.campaigns.length);
		const out = { data: toV7(full.data) as unknown as LedgerData };
		// v5 only appends a switched-off "Previously on" section
		expect(out.data.campaigns.map((c) => ({ ...c, sections: c.sections.filter((x) => x.type !== 'last-session') }))).toEqual(
			v3.campaigns.map((c) => ({ ...c, sections: c.sections.filter((x) => x.type !== 'last-session') }))
		);
		expect(out.data.users).toEqual(v3.users);
		expect(out.data.bookmarks).toEqual(v3.bookmarks);
		expect(out.data.themes).toEqual([]);
		// no stored theme = the Ledger default, which renders like before
		expect(publishedTheme(out.data, 'c-glass-prairie')).toEqual(defaultTheme());
	});
	it('v4 -> v5 adds "Previously on" switched off, without touching anything else (then v6 adds relations)', async () => {
		const { migrate, CURRENT_VERSION } = await import('./migrations');
		const { toV7 } = await import('./legacy.test-helper');
		const seed = toV7(createSeed(Date.parse('2026-12-01T00:00:00Z'))) as unknown as LedgerData;
		const v4 = {
			...structuredClone(seed),
			version: 4,
			campaigns: seed.campaigns.map((c) => ({ ...structuredClone(c), sections: c.sections.filter((x) => x.type !== 'last-session') }))
		};
		const full = migrate(v4 as never)!;
		expect(full.data.version).toBe(CURRENT_VERSION);
		const out = { data: toV7(full.data) as unknown as LedgerData };
		for (const [i, c] of out.data.campaigns.entries()) {
			expect(c.sections.slice(0, -1)).toEqual(v4.campaigns[i].sections);
			expect(c.sections.at(-1)).toEqual({ id: 's-last-session', type: 'last-session', title: 'Previously on', enabled: false });
		}
		expect(out.data.entries).toEqual(v4.entries);
	});
	it('refuses data from a newer build instead of overwriting it', async () => {
		const { migrate } = await import('./migrations');
		expect(() => migrate({ version: 99 } as never)).toThrow(/newer/);
	});
});

describe('session trail', () => {
	it('lists the sessions that link to a place, newest first, apart from other mentions', () => {
		const c = camp('ninefold-tide');
		const shoals = entryDetail(data, user('u-ines'), c, 'nt-shoals')!;
		// #12 links it in its text, #11 through its Left open line
		expect(shoals.sessionTrail.map((t) => t.number)).toEqual([12, 11]);
		expect(shoals.backlinks.some((b) => b.kind === 'session')).toBe(false);
	});
	it('ignores a GM-only Left open line for players', () => {
		const c = camp('long-spring');
		expect(entryDetail(data, user('u-ines'), c, 'ls-pest')!.sessionTrail.map((t) => t.ref.id)).toEqual(['ls-s7']);
		expect(entryDetail(data, user('u-mira'), c, 'ls-pest')!.sessionTrail).toEqual([]);
	});
});

describe('left open', () => {
	it('shows a shared line to players and a GM-only line only to the GM', () => {
		const nt = camp('ninefold-tide');
		const asPlayer = entryDetail(data, user('u-dana'), nt, 'nt-s11')!.leftOpen!;
		expect(asPlayer.clue).toMatch(/Pell/);
		expect(asPlayer.gmOnly).toBe(false);
		expect(asPlayer.followUpAt).toMatchObject({ id: 'nt-shoals' });
		const ls = camp('long-spring');
		expect(entryDetail(data, user('u-ines'), ls, 'ls-s7')!.leftOpen!.gmOnly).toBe(true);
		expect(entryDetail(data, user('u-mira'), ls, 'ls-s7')!.leftOpen).toBeNull();
	});
	it('shows a link the viewer cannot see as unknown, without its id', () => {
		const nt = camp('ninefold-tide');
		data.entries.find((e) => e.id === 'nt-s11')!.session!.leftOpen!.followUpAtId = 'nt-vault';
		const lo = entryDetail(data, user('u-dana'), nt, 'nt-s11')!.leftOpen!;
		expect(lo.followUpAt).toBe('unknown');
		expect(JSON.stringify(lo)).not.toContain('nt-vault');
	});
});

describe('previously on', () => {
	it('picks the last session already played, not next week’s prep', () => {
		const c = camp('ninefold-tide');
		const last = lastSession(data, user('u-dana'), c, '2026-12-01')!;
		expect(last.number).toBe(11);
		expect(last.leftOpen?.clue).toMatch(/Pell/);
		expect(lastSession(data, user('u-dana'), c, '2026-12-06')!.number).toBe(12);
		expect(lastSession(data, user('u-dana'), c, '2026-01-01')).toBeNull();
	});
	it('hides a GM-only Left open line from players', () => {
		const c = camp('long-spring');
		expect(lastSession(data, user('u-ines'), c, '2026-12-01')!.leftOpen).not.toBeNull();
		expect(lastSession(data, user('u-mira'), c, '2026-12-01')!.leftOpen).toBeNull();
	});
});

describe('Markdown text: secrets and footnotes', () => {
	it('sends GM secrets, and links inside them, only to the GM', () => {
		const c = camp('ninefold-tide');
		const mags = data.entries.find((e) => e.id === 'nt-mags')!;
		mags.body = doc('Open text.[^1]\n\n:::secret\nShe sold the map to [[nt-vault|the Vault]].[^2]\n:::\n\n[^1]: Public note.\n[^2]: Secret note.');
		const asPlayer = renderDoc(data, user('u-dana'), c, mags.body);
		const asGm = renderDoc(data, user('u-ines'), c, mags.body);
		expect(JSON.stringify(asPlayer)).not.toMatch(/Vault|sold|Secret note/);
		expect(asPlayer.map((b) => b.t)).toEqual(['p', 'notes']);
		expect(asPlayer[1].t === 'notes' && asPlayer[1].items).toHaveLength(1);
		expect(asGm.map((b) => b.t)).toEqual(['p', 'secret', 'notes']);
		expect(asGm[2].t === 'notes' && asGm[2].items).toHaveLength(2);
	});
	it('does not reveal a link inside a secret as a mention to players', () => {
		const c = camp('ninefold-tide');
		const mags = data.entries.find((e) => e.id === 'nt-mags')!;
		mags.body = doc(':::secret\nMeets [[nt-quay|the quay]] at night.\n:::');
		const linked = (viewer: string) => entryDetail(data, user(viewer), c, 'nt-quay')!.backlinks.map((r) => r.id);
		expect(linked('u-ines')).toContain('nt-mags');
		expect(linked('u-dana')).not.toContain('nt-mags');
	});
});
