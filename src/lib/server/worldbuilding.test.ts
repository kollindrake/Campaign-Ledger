import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry, LedgerData, Webhook } from '#lib/types';
import { createSeed } from './seed';
import { toV7 } from './legacy.test-helper';

// Server-side integration tests for the worldbuilding features: they run the
// real services against an in-memory ledger (or a temporary file for the
// restart tests), the same way the routes call them.

const NOW = Date.parse('2026-12-01T00:00:00Z');

/** A v6 ledger, shaped like one written by the build before this change. */
function v6Ledger(): Record<string, unknown> {
	const seed = toV7(createSeed(NOW)) as unknown as LedgerData;
	const {
		properties: _p,
		propertyKits: _k,
		reminders: _r,
		timelineEras: _e,
		timelineElements: _el,
		webhooks: _w,
		webhookDeliveries: _d,
		...rest
	} = structuredClone(seed);
	const OLD_CAL = ['epoch', 'months', 'weekdays', 'weekdayAtEpoch', 'yearLabel', 'formatStyle', 'format'];
	return {
		...rest,
		version: 6,
		campaigns: rest.campaigns.map((c) => ({ ...c, navGroups: c.navGroups.filter((g) => g !== 'config') })),
		entries: rest.entries
			.filter((e) => e.kind !== 'timeline')
			.map((e) => (e.calendar ? { ...e, calendar: Object.fromEntries(Object.entries(e.calendar).filter(([k]) => OLD_CAL.includes(k))) } : e))
	};
}

async function services() {
	const store = await import('./store');
	return {
		store,
		entries: await import('./entries'),
		properties: await import('./properties'),
		calendars: await import('./calendars'),
		timelines: await import('./timelines'),
		webhooks: await import('./webhooks')
	};
}

const form = (o: Record<string, string | string[]>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
	return f;
};

describe('migration v6 → v7', () => {
	it('adds the new tables and samples without changing existing data', async () => {
		const { migrate, CURRENT_VERSION } = await import('./migrations');
		const v6 = v6Ledger() as unknown as LedgerData;
		const before = structuredClone(v6);
		const full = migrate(v6 as never)!;
		expect(full.from).toBe(6);
		expect(full.data.version).toBe(CURRENT_VERSION);
		// compare in the version 7 shape: the v7 -> v8 step is checked on its own
		const out = { data: toV7(full.data) as unknown as LedgerData };
		// every existing row survives
		for (const key of ['users', 'bookmarks', 'relations', 'themes'] as const) expect(out.data[key]).toEqual(before[key]);
		for (const e of before.entries) {
			const after = out.data.entries.find((x) => x.id === e.id)!;
			if (!e.calendar) expect(after).toEqual(e);
			else for (const [k, v] of Object.entries(e.calendar)) expect((after.calendar as never)[k]).toEqual(v);
		}
		for (const [i, c] of out.data.campaigns.entries()) expect(c).toEqual({ ...before.campaigns[i], navGroups: [...before.campaigns[i].navGroups, 'config'] });
		// new tables exist and the samples point at real entries
		expect(out.data.webhooks).toEqual([]);
		expect(out.data.propertyKits.length).toBeGreaterThan(0);
		expect(out.data.entries.some((e) => e.kind === 'timeline')).toBe(true);
		const ids = new Set(out.data.entries.map((e) => e.id));
		for (const p of out.data.properties) expect(ids.has(p.entryId)).toBe(true);
		for (const el of out.data.timelineElements) expect(ids.has(el.timelineId)).toBe(true);
	});

	it('never overwrites calendar settings a GM already chose, or an entry with a sample id', async () => {
		const { migrate } = await import('./migrations');
		const v6 = v6Ledger() as unknown as LedgerData;
		const harbor = v6.entries.find((e) => e.id === 'nt-cal-harbor')!;
		(harbor.calendar as unknown as Record<string, unknown>).suffix = 'AR';
		v6.entries.push({ ...structuredClone(v6.entries.find((e) => e.kind === 'location')!), id: 'nt-tl-chronicle', name: 'My own entry' });
		const out = migrate(v6 as never)!;
		expect(out.data.entries.find((e) => e.id === 'nt-cal-harbor')!.calendar!.suffix).toBe('AR');
		const mine = out.data.entries.filter((e) => e.id === 'nt-tl-chronicle');
		expect(mine).toHaveLength(1);
		expect(mine[0].name).toBe('My own entry');
		expect(out.data.timelineElements.some((x) => x.timelineId === 'nt-tl-chronicle')).toBe(false);
	});
});

describe('persistence across a restart', () => {
	let dir: string;
	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-'));
		vi.stubEnv('LEDGER_DATA', path.join(dir, 'ledger.json'));
		vi.resetModules();
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.resetModules();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('migrates a v6 file on disk, keeps a backup, and keeps new records after a reload', async () => {
		const file = path.join(dir, 'ledger.json');
		fs.writeFileSync(file, JSON.stringify(v6Ledger()));
		let s = await services();
		const data = s.store.db();
		expect(data.version).toBe((await import('./migrations')).CURRENT_VERSION);
		expect(fs.existsSync(`${file}.v6.bak`)).toBe(true);

		const campaign = data.campaigns.find((c) => c.slug === 'ninefold-tide')!;
		const gm = data.users.find((u) => u.id === 'u-ines')!;
		const sabine = data.entries.find((e) => e.id === 'nt-sabine')!;
		const prop = s.properties.addProperty(data, campaign, gm, sabine, form({ name: 'Luck', type: 'number', value: '3', visibility: 'members' }));
		expect('id' in prop).toBe(true);
		const kitId = s.properties.saveKit(campaign, gm, null, { name: 'Ship', description: '', entryKinds: [], visibility: 'members', properties: [] });
		const input = s.calendars.readReminderForm(data, gm, campaign, form({ calendarId: 'nt-cal-harbor', title: 'Tide turns', year: '1207', month: '8', day: '20', recurrence: 'none', visibility: 'members' }));
		expect('error' in input).toBe(false);
		const rem = s.calendars.createReminder(data, campaign, gm, input as never);
		const era = s.timelines.saveEra(data, campaign, gm, 'nt-tl-chronicle', null, { name: 'Age of Lamps', abbreviation: 'AL', description: '', startYear: 1300, endYear: null, color: null, icon: null, visibility: 'members' });
		expect(era).toBeTruthy();

		// "restart": drop every module and read the file again
		vi.resetModules();
		s = await services();
		const again = s.store.db();
		expect(again.properties.some((p) => 'id' in prop && p.id === prop.id && p.value === 3)).toBe(true);
		expect(again.propertyKits.some((k) => k.id === kitId)).toBe(true);
		expect(again.reminders.some((r) => r.id === rem.id && r.title === 'Tide turns')).toBe(true);
		expect(again.timelineEras.some((e) => e.id === era)).toBe(true);
	});
});

describe('with the demo ledger', () => {
	let data: LedgerData;
	let s: Awaited<ReturnType<typeof services>>;
	const user = (id: string) => data.users.find((u) => u.id === id)!;
	const camp = (slug: string) => data.campaigns.find((c) => c.slug === slug)!;
	const entry = (id: string) => data.entries.find((e) => e.id === id)!;

	beforeEach(async () => {
		vi.resetModules();
		s = await services();
		data = createSeed(NOW);
		s.store.__setData(data);
	});
	afterEach(() => {
		s.webhooks.__setTransport(null);
		s.store.__setData(null);
	});

	describe('GM-only protection', () => {
		it('hides GM-only properties and never leaks them through a shared formula', () => {
			const c = camp('ninefold-tide');
			const asPlayer = s.properties.propertyViews(data, user('u-dana'), c, entry('nt-mags'));
			const json = JSON.stringify(asPlayer);
			expect(json).not.toContain('Debt to the Admiralty');
			expect(json).not.toContain('340');
			const shared = asPlayer.groups.flatMap((g) => g.items).find((p) => p.name === 'Owes (shared)')!;
			expect(shared.error?.code).toBe('hidden');
			const asGm = s.properties.propertyViews(data, user('u-ines'), c, entry('nt-mags'));
			expect(asGm.groups.flatMap((g) => g.items).find((p) => p.name === 'Owes (shared)')!.display).toBe('340');
		});
		it('hides GM-only reminders, timeline elements and kits from players', () => {
			const c = camp('ninefold-tide');
			const month = (v: string) => s.calendars.calendarMonth(data, user(v), c, 'nt-cal-harbor', 1207, 8)!;
			const titles = (v: string) => month(v).weeks.flat().flatMap((d) => d?.items ?? []).map((i) => i.title);
			expect(titles('u-ines')).toContain('Marr pays Mags');
			expect(titles('u-dana')).not.toContain('Marr pays Mags');
			const tl = (v: string) => JSON.stringify(s.timelines.timelineView(data, user(v), c, 'nt-tl-chronicle'));
			expect(tl('u-ines')).toContain('nt-vault');
			expect(tl('u-dana')).not.toContain('nt-vault');
			data.propertyKits[0].visibility = 'gm';
			const kit = data.propertyKits[0];
			const kc = data.campaigns.find((x) => x.id === kit.campaignId)!;
			const player = kc.members.find((m) => m.role === 'player')!.userId;
			expect(s.properties.kitsFor(data, user(player), kc).some((k) => k.id === kit.id)).toBe(false);
		});
		it('only lets the GM or the character’s player change values', () => {
			const c = camp('ninefold-tide');
			const sabine = entry('nt-sabine');
			const player = sabine.character!.playerId!;
			const other = c.members.find((m) => m.role === 'player' && m.userId !== player)!.userId;
			const hp = s.properties.propertiesOf(data, 'nt-sabine').find((p) => p.name === 'HP')!;
			expect('error' in s.properties.setPropertyValue(data, c, user(other), sabine, hp.id, '5')).toBe(true);
			expect(s.properties.setPropertyValue(data, c, user(player), sabine, hp.id, '5')).toEqual({ value: 5 });
		});
	});

	describe('campaign isolation', () => {
		it('never applies a kit to another campaign’s entries or uses another campaign’s kit', () => {
			const nt = camp('ninefold-tide');
			const gm = user('u-ines');
			const otherEntry = data.entries.find((e) => e.campaignId !== nt.id)!;
			const kit = data.propertyKits.find((k) => k.campaignId === nt.id)!;
			const r = s.properties.applyKitToEntries(data, nt, gm, kit.id, [otherEntry.id], false);
			expect(r).toEqual({ error: 'Tick at least one entry.' });
			const foreignKit = data.propertyKits.find((k) => k.campaignId !== nt.id)!;
			expect('error' in s.properties.applyKitToEntries(data, nt, gm, foreignKit.id, ['nt-sabine'], false)).toBe(true);
		});
		it('does not show another campaign’s timeline or calendar', () => {
			const ls = camp('long-shadow') ?? data.campaigns.find((c) => c.id !== 'c-ninefold-tide')!;
			const viewer = user(ls.members.find((m) => m.role === 'gm')!.userId);
			expect(s.timelines.timelineView(data, viewer, ls, 'nt-tl-chronicle')).toBeNull();
			expect(s.calendars.calendarMonth(data, viewer, ls, 'nt-cal-harbor')).toBeNull();
		});
	});

	describe('deleting an entry', () => {
		it('keeps references as unresolved labels and restores cleanly', () => {
			const c = camp('ninefold-tide');
			const gm = user('u-ines');
			const quay = entry('nt-quay');
			expect(s.entries.deleteEntry(c, gm, quay.id)).toBe(true);
			// the reminder about it survives, the entry no longer resolves
			const fair = data.reminders.find((r) => r.id === 'nt-rem-fair')!;
			expect(fair).toBeTruthy();
			const view = s.timelines.timelineView(data, gm, c, 'nt-tl-chronicle')!;
			const about = view.groups.flatMap((g) => g.elements).filter((e) => e.ref === 'removed');
			const usedOnTimeline = data.timelineElements.some((x) => x.timelineId === 'nt-tl-chronicle' && x.entryId === quay.id);
			expect(about.length > 0).toBe(usedOnTimeline);
			expect(JSON.stringify(view)).not.toContain(`/e/${quay.id}`);
			expect(s.entries.restoreEntry(c, gm, quay.id)).toBe(true);
			expect(entry('nt-quay').deletedAt).toBeNull();
		});
	});

	describe('calendar inheritance', () => {
		it('shows the parent calendar’s reminders on the child, marked and not deletable there', () => {
			const c = camp('ninefold-tide');
			const gm = user('u-ines');
			const temple = entry('nt-cal-temple');
			expect(temple.calendar!.parentId).toBe('nt-cal-harbor');
			const a = s.calendars.agenda(data, gm, c, 'nt-cal-temple', undefined, 400)!;
			const inherited = a.items.filter((i) => i.inheritedFrom);
			expect(inherited.length).toBeGreaterThan(0);
			expect(inherited.every((i) => i.inheritedFrom && i.inheritedFrom.id === 'nt-cal-harbor')).toBe(true);
			expect(s.calendars.deleteReminder(c, 'nt-rem-fair', 'nt-cal-temple')).toBe(false);
			expect(data.reminders.some((r) => r.id === 'nt-rem-fair')).toBe(true);
		});
	});

	describe('automatic advancement', () => {
		it('advances once per real day, catches up after downtime, and never twice', () => {
			const c = camp('ninefold-tide');
			const harbor = entry('nt-cal-harbor');
			harbor.calendar!.currentDay = null;
			harbor.calendar!.autoAdvance = { enabled: true, lastAdvancedOn: null };
			const start = c.currentDay ?? 0;
			expect(s.calendars.runAutoAdvance(new Date('2026-12-01T09:00:00Z'))).toEqual([]); // starts counting
			expect(s.calendars.runAutoAdvance(new Date('2026-12-01T23:00:00Z'))).toEqual([]);
			expect(s.calendars.runAutoAdvance(new Date('2026-12-04T01:00:00Z'))).toEqual([{ campaignId: c.id, calendarId: harbor.id, days: 3 }]);
			expect(s.calendars.runAutoAdvance(new Date('2026-12-04T02:00:00Z'))).toEqual([]);
			expect(c.currentDay).toBe(start + 3);
		});
	});

	describe('webhooks', () => {
		function hook(over: Partial<Webhook> = {}): Webhook {
			const h: Webhook = {
				id: `wh-${data.webhooks.length + 1}`,
				campaignId: 'c-ninefold-tide',
				name: 'Test',
				description: '',
				url: 'https://hooks.example.com/x',
				enabled: true,
				events: ['entry.created', 'entry.updated', 'entry.deleted'],
				entryKinds: [],
				tags: [],
				type: 'payload',
				template: '',
				secret: 'shh',
				includePrivate: false,
				lastDeliveryAt: null,
				lastStatus: null,
				createdAt: '2026-12-01T00:00:00Z',
				updatedAt: '2026-12-01T00:00:00Z',
				...over
			};
			data.webhooks.push(h);
			return h;
		}
		const subject = (e: Entry) => ({ campaignId: data.campaigns.find((c) => c.worldId === e.worldId)!.id, event: 'entry.updated' as const, actorId: 'u-ines', subject: { type: 'entry', id: e.id, name: e.name, kind: e.kind, path: '/x', visibility: e.visibility, tags: e.tags ?? [] } });

		it('refuses internal destinations', () => {
			for (const u of ['http://example.com', 'https://localhost/x', 'https://127.0.0.1/', 'https://10.0.0.5/', 'https://[::1]/', 'https://169.254.169.254/latest', 'https://printer.local/', 'https://user:pw@example.com/'])
				expect(s.webhooks.validateDestination(u)).not.toBeNull();
			expect(s.webhooks.validateDestination('https://discord.com/api/webhooks/1/abc')).toBeNull();
			expect(s.webhooks.isRestrictedAddress('::ffff:192.168.1.1')).toBe(true);
			expect(s.webhooks.isRestrictedAddress('93.184.216.34')).toBe(false);
		});
		it('filters by event, kind, tag and GM-only content', () => {
			const h = hook({ entryKinds: ['character'] });
			expect(s.webhooks.matches(h, subject(entry('nt-sabine')))).toBe(true);
			expect(s.webhooks.matches(h, subject(entry('nt-quay')))).toBe(false);
			const vault = entry('nt-vault');
			expect(vault.visibility).toBe('gm');
			const any = hook();
			expect(s.webhooks.matches(any, subject(vault))).toBe(false);
			expect(s.webhooks.matches(hook({ includePrivate: true }), subject(vault))).toBe(true);
			expect(s.webhooks.matches(hook({ tags: ['no-such-tag'] }), subject(entry('nt-sabine')))).toBe(false);
			expect(s.webhooks.matches(hook({ enabled: false }), subject(entry('nt-sabine')))).toBe(false);
			expect(s.webhooks.matches(hook({ campaignId: 'c-other' }), subject(entry('nt-sabine')))).toBe(false);
		});
		it('queues an event after a save, signs it and records success', async () => {
			hook();
			const sent: { body: string; headers: Record<string, string> }[] = [];
			s.webhooks.__setTransport(async (_u, body, headers) => (sent.push({ body, headers }), { status: 204 }));
			const c = camp('ninefold-tide');
			const input = s.entries.readEntryForm(data, user('u-ines'), c, form({ kind: 'location', name: 'Gull Steps', visibility: 'members' }));
			expect('error' in input).toBe(false);
			s.entries.createEntry(c, user('u-ines'), input as never);
			expect(await s.webhooks.processDue(new Date(Date.now() + 1000))).toBe(1);
			expect(sent).toHaveLength(1);
			const body = JSON.parse(sent[0].body);
			expect(body.event).toBe('entry.created');
			expect(body.subject.name).toBe('Gull Steps');
			expect(sent[0].headers['x-ledger-signature']).toBe(s.webhooks.sign('shh', sent[0].headers['x-ledger-timestamp'], sent[0].body));
			expect(data.webhookDeliveries[0].state).toBe('success');
		});
		it('never puts GM-only entries in a default webhook', async () => {
			hook();
			const c = camp('ninefold-tide');
			const input = s.entries.readEntryForm(data, user('u-ines'), c, form({ kind: 'location', name: 'Secret cove', visibility: 'gm' }));
			s.entries.createEntry(c, user('u-ines'), input as never);
			expect(data.webhookDeliveries).toHaveLength(0);
		});
		it('retries server errors with backoff and gives up on permanent client errors', async () => {
			const h = hook();
			let status = 500;
			s.webhooks.__setTransport(async () => ({ status }));
			s.webhooks.emit(subject(entry('nt-sabine')));
			const d = data.webhookDeliveries[0];
			await s.webhooks.attempt(d.id);
			expect(d.state).toBe('pending');
			expect(d.attempts).toHaveLength(1);
			expect(Date.parse(d.nextAttemptAt!)).toBeGreaterThan(Date.now() + 20_000);
			// network failure is retried too
			s.webhooks.__setTransport(async () => {
				throw new Error('connect ECONNREFUSED');
			});
			await s.webhooks.attempt(d.id);
			expect(d.state).toBe('pending');
			expect(d.attempts[1].error).toMatch(/ECONNREFUSED/);
			// 404 is permanent
			status = 404;
			s.webhooks.__setTransport(async () => ({ status }));
			await s.webhooks.attempt(d.id);
			expect(d.state).toBe('failed');
			expect(h.lastStatus).toMatch(/404/);
			// a GM can put it back in the queue
			expect(s.webhooks.retry(d.id)).toBe(true);
			s.webhooks.__setTransport(async () => ({ status: 200 }));
			await s.webhooks.attempt(d.id);
			expect(d.state).toBe('success');
		});
		it('stops after the last attempt', async () => {
			hook();
			s.webhooks.__setTransport(async () => ({ status: 503 }));
			s.webhooks.emit(subject(entry('nt-sabine')));
			const d = data.webhookDeliveries[0];
			for (let i = 0; i < s.webhooks.MAX_ATTEMPTS; i++) await s.webhooks.attempt(d.id);
			expect(d.state).toBe('failed');
			expect(d.attempts).toHaveLength(s.webhooks.MAX_ATTEMPTS);
		});
		it('keeps the secret out of what the settings page receives', () => {
			const h = hook({ secret: 'super-secret-value' });
			const pub = s.webhooks.publicHook(h);
			expect(JSON.stringify(pub)).not.toContain('super-secret-value');
			expect(pub.secretHint).toBe('••••alue');
		});
	});
});
