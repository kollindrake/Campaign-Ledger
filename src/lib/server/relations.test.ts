import { beforeEach, describe, expect, it } from 'vitest';
import { canViewRelation } from './access';
import { migrate } from './migrations';
import { readRelationForm, relationsFor, relationsOf } from './relations';
import { createSeed } from './seed';
import { layoutWeb } from '#lib/web-layout';
import { imagePdf } from '#lib/pdf';
import type { Entry, LedgerData } from '#lib/types';

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const camp = (slug: string) => data.campaigns.find((c) => c.slug === slug)!;
const form = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.set(k, v);
	return f;
};

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
});

describe('relation visibility', () => {
	it('shows GM-only relations to the GM only', () => {
		const c = camp('ninefold-tide');
		const secret = data.relations.find((r) => r.fromId === 'nt-mags' && r.toId === 'nt-marr')!;
		expect(secret.visibility).toBe('gm');
		expect(canViewRelation(data, user('u-ines'), c, secret)).toBe(true);
		expect(canViewRelation(data, user('u-dana'), c, secret)).toBe(false);
	});
	it('hides a shared relation whose other end is a GM-only entry', () => {
		const c = camp('ninefold-tide');
		const asPlayer = relationsFor(data, user('u-dana'), c);
		expect(JSON.stringify(asPlayer)).not.toContain('nt-vault');
		expect(relationsFor(data, user('u-ines'), c).some((r) => r.to.id === 'nt-vault')).toBe(true);
		expect(relationsOf(data, user('u-dana'), c, 'nt-teodor').map((r) => r.to.id)).toEqual(['nt-abbey']);
	});
	it('hides relations to deleted entries and from other campaigns and non-members', () => {
		const c = camp('ninefold-tide');
		data.entries.find((e) => e.id === 'nt-pell')!.deletedAt = '2026-11-30T00:00:00Z';
		expect(relationsFor(data, user('u-ines'), c).some((r) => r.from.id === 'nt-pell' || r.to.id === 'nt-pell')).toBe(false);
		expect(relationsFor(data, user('u-ines'), camp('glass-prairie')).every((r) => r.from.id.startsWith('gp-'))).toBe(true);
		expect(relationsFor(data, user('u-sam'), c)).toEqual([]); // Sam is not in this campaign
	});
});

describe('relation form', () => {
	it('accepts two entries the GM can see', () => {
		const r = readRelationForm(data, user('u-ines'), camp('ninefold-tide'), form({ fromId: 'nt-wren', toId: 'nt-oriel', label: 'sells oil to', tone: 'ally', twoWay: 'on', shared: 'on' }));
		expect(r).toEqual({ fromId: 'nt-wren', toId: 'nt-oriel', label: 'sells oil to', reverseLabel: 'sells oil to', tone: 'ally', visibility: 'members', typeId: null, description: '', metadata: {} });
	});
	it('rejects self-relations, missing labels and entries from another campaign', () => {
		const c = camp('ninefold-tide');
		expect(readRelationForm(data, user('u-ines'), c, form({ fromId: 'nt-wren', toId: 'nt-wren', label: 'x' }))).toHaveProperty('error');
		expect(readRelationForm(data, user('u-ines'), c, form({ fromId: 'nt-wren', toId: 'nt-oriel', label: '  ' }))).toHaveProperty('error');
		expect(readRelationForm(data, user('u-ines'), c, form({ fromId: 'nt-wren', toId: 'gp-rook', label: 'knows' }))).toHaveProperty('error');
	});
	it('defaults to GM only and neutral', () => {
		const r = readRelationForm(data, user('u-ines'), camp('ninefold-tide'), form({ fromId: 'nt-wren', toId: 'nt-oriel', label: 'x', tone: 'bogus' }));
		expect(r).toMatchObject({ visibility: 'gm', tone: 'neutral', reverseLabel: null });
	});
});

describe('migration to version 6', () => {
	it('adds the sample relations only between existing demo entries', () => {
		const { relations, ...rest } = data;
		// version 5 entries all belonged to a campaign
		const home = (e: Entry) => ({ ...e, campaignId: e.campaignId ?? data.campaigns.find((c) => c.worldId === e.worldId)!.id });
		const v5 = { ...rest, version: 5, entries: data.entries.filter((e) => e.id !== 'nt-marr').map(home) };
		const out = migrate(v5 as never)!;
		expect(out.data.version).toBeGreaterThanOrEqual(6);
		expect(out.data.relations.length).toBeGreaterThan(10);
		expect(out.data.relations.some((r) => r.fromId === 'nt-marr' || r.toId === 'nt-marr')).toBe(false);
		const empty = migrate({ ...rest, version: 5, entries: [] } as never)!;
		expect(empty.data.relations).toEqual([]);
		expect(relations.length).toBeGreaterThan(0);
	});
});

describe('web layout and PDF', () => {
	it('lays out the same way every time and keeps linked entries closer', () => {
		const ids = ['a', 'b', 'c', 'd'];
		const links = [{ a: 'a', b: 'b' }];
		const one = layoutWeb(ids, links);
		expect(layoutWeb(ids, links)).toEqual(one);
		const d = (p: string, q: string) => Math.hypot(one.get(p)!.x - one.get(q)!.x, one.get(p)!.y - one.get(q)!.y);
		expect(d('a', 'b')).toBeLessThan(d('c', 'd'));
	});
	it('writes a well-formed one-page PDF', () => {
		const pdf = new TextDecoder('latin1').decode(imagePdf(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 400, 200, 'The Ninefold Tide (Inés’ copy)', 'Relations web'));
		expect(pdf.startsWith('%PDF-1.4')).toBe(true);
		expect(pdf).toContain('/Count 1');
		expect(pdf).toContain('In\\351s\' copy');
		const xref = Number(pdf.match(/startxref\n(\d+)/)![1]);
		expect(pdf.slice(xref, xref + 4)).toBe('xref');
	});
});
