import { afterEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import type { LedgerData } from '#lib/types';
import { CURRENT_VERSION } from '../migrations';
import { createSeed } from '../seed';
import { toV7 } from '../legacy.test-helper';
import { migrateSchema, pendingMigrations, type Db } from './connect';
import { compareLedgers, importLedger, upgradeStoredData } from './import';
import { applyChanges, diff, loadLedger, setDataVersion } from './ledger';
import { testDb } from './pglite.test-helper';
import { TABLES } from './tables';
import { validateLedger } from './validate';

// Schema migration 0002 (worlds) on a database written by the previous build.

let close: (() => Promise<void>) | null = null;
afterEach(async () => {
	await close?.();
	close = null;
});

/** Write a version 7 ledger the way the 0001 schema stored it. */
async function writeV7(db: Db, v7: Record<string, unknown>) {
	const cols = await sql<{ table_name: string; column_name: string }>`select table_name, column_name from information_schema.columns where table_schema = 'public'`.execute(db);
	const have = new Map<string, Set<string>>();
	for (const r of cols.rows) (have.get(r.table_name) ?? have.set(r.table_name, new Set()).get(r.table_name)!).add(r.column_name);
	await db.transaction().execute(async (trx) => {
		await sql`set constraints all deferred`.execute(trx);
		for (const spec of TABLES) {
			const columns = have.get(spec.table);
			if (!columns) continue; // added by 0002
			const rows = spec.rows(v7 as unknown as LedgerData).map((r) =>
				Object.fromEntries(Object.entries(r).filter(([k]) => columns.has(k)).map(([k, v]) => [k, k === 'doc' ? JSON.stringify(v) : v]))
			);
			for (let i = 0; i < rows.length; i += 200) await trx.insertInto(spec.table).values(rows.slice(i, i + 200)).execute();
		}
		await setDataVersion(trx, 7);
	});
}

describe('schema 0002: worlds', () => {
	it('upgrades a version 7 database in place without losing anything', async () => {
		const t = await testDb({ upTo: '0001_ledger_tables' });
		close = t.close;
		const v7 = toV7(createSeed(Date.parse('2026-12-01T00:00:00Z')));
		await writeV7(t.db, v7);
		expect(await pendingMigrations(t.db)).toEqual(['0002_worlds', '0003_knowledge', '0004_accounts', '0005_gm_roles', '0006_maps', '0007_account_security', '0008_campaign_owner', '0009_data_import', '0010_accounts_and_roles']);

		expect(await migrateSchema(t.db)).toEqual(['0002_worlds', '0003_knowledge', '0004_accounts', '0005_gm_roles', '0006_maps', '0007_account_security', '0008_campaign_owner', '0009_data_import', '0010_accounts_and_roles']);
		expect(await upgradeStoredData(t.db)).toBe(7);
		const back = (await loadLedger(t.db))!.data;

		expect(back.version).toBe(CURRENT_VERSION);
		expect(validateLedger(back)).toEqual([]);
		expect(back.worlds.map((w) => w.id).sort()).toEqual((v7.campaigns as { slug: string }[]).map((c) => `w-${c.slug}`).sort());
		// stripping the world fields again gives exactly the stored version 7 data
		expect(compareLedgers(toV7(back) as never, v7 as never)).toEqual([]);
		// projection columns agree with the objects
		const rows = await sql<{ id: string; world_id: string; campaign_id: string | null; slug: string }>`select id, world_id, campaign_id, slug from entries`.execute(t.db);
		for (const r of rows.rows) {
			const e = back.entries.find((x) => x.id === r.id)!;
			expect([r.world_id, r.campaign_id, r.slug]).toEqual([e.worldId, e.campaignId, e.slug]);
		}
		const members = await sql<{ n: number }>`select count(*)::int as n from world_members`.execute(t.db);
		expect(members.rows[0].n).toBe(back.worlds.reduce((n, w) => n + w.members.length, 0));
	});

	it('refuses rows that cross worlds or put a campaign in the wrong world', async () => {
		const t = await testDb();
		close = t.close;
		const seed = createSeed();
		await importLedger(t.db, JSON.stringify(seed));
		const data = (await loadLedger(t.db))!.data;
		const prev = diff(data).next;

		// an entry whose campaign belongs to another world
		const e = data.entries.find((x) => x.campaignId !== null)!;
		const foreign = data.campaigns.find((c) => c.worldId !== e.worldId)!;
		e.campaignId = foreign.id;
		await expect(t.db.transaction().execute((trx) => applyChanges(trx, diff(data, prev)))).rejects.toThrow();

		// a page in a directory of another world
		const d2 = (await loadLedger(t.db))!.data;
		const p2 = diff(d2).next;
		const page = d2.entries.find((x) => x.directoryId)!;
		page.directoryId = d2.directories.find((d) => d.worldId !== page.worldId)!.id;
		await expect(t.db.transaction().execute((trx) => applyChanges(trx, diff(d2, p2)))).rejects.toThrow();
	});

	it('keeps page slugs unique per world but allows the same slug in two worlds', async () => {
		const t = await testDb();
		close = t.close;
		await importLedger(t.db, JSON.stringify(createSeed()));
		const data = (await loadLedger(t.db))!.data;
		const [a, b] = [data.entries.find((e) => e.worldId === data.worlds[0].id)!, data.entries.filter((e) => e.worldId === data.worlds[0].id)[1]];
		const other = data.entries.find((e) => e.worldId === data.worlds[1].id)!;
		const prev = diff(data).next;
		other.slug = a.slug; // same slug, other world: fine
		await t.db.transaction().execute((trx) => applyChanges(trx, diff(data, prev)));
		const prev2 = diff(data).next;
		b.slug = a.slug; // same world: refused at commit
		await expect(t.db.transaction().execute((trx) => applyChanges(trx, diff(data, prev2)))).rejects.toThrow();
	});

	it('schema 0003: refuses a relationship type or template from another world and stores history', async () => {
		const t = await testDb();
		close = t.close;
		await importLedger(t.db, JSON.stringify(createSeed()));
		const data = (await loadLedger(t.db))!.data;
		const prev = diff(data).next;
		const r = data.relations[0];
		r.typeId = data.relationshipTypes.find((x) => x.worldId !== r.worldId)!.id;
		await expect(t.db.transaction().execute((trx) => applyChanges(trx, diff(data, prev)))).rejects.toThrow();

		const d2 = (await loadLedger(t.db))!.data;
		const p2 = diff(d2).next;
		const e = d2.entries[0];
		const other = d2.worlds.find((w) => w.id !== e.worldId)!;
		d2.templates.push({ id: 'tpl-x', worldId: other.id, name: 'X', description: '', kind: e.kind, fields: [], body: { type: 'doc', content: [] }, archivedAt: null, createdAt: '', updatedAt: '', updatedBy: 'u-ines' });
		e.templateId = 'tpl-x';
		await expect(t.db.transaction().execute((trx) => applyChanges(trx, diff(d2, p2)))).rejects.toThrow();

		const d3 = (await loadLedger(t.db))!.data;
		const p3 = diff(d3).next;
		d3.revisions.push({ id: 'rev-1', worldId: e.worldId, entryId: e.id, number: 1, name: e.name, summary: e.summary, body: e.body, createdAt: '2026-12-01T00:00:00Z', createdBy: 'u-ines' });
		await t.db.transaction().execute((trx) => applyChanges(trx, diff(d3, p3)));
		expect((await loadLedger(t.db))!.data.revisions.map((x) => x.id)).toEqual(['rev-1']);
	});
});
