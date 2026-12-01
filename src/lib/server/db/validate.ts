import type { LedgerData } from '#lib/types';
import { keyOf, TABLES } from './tables';

// Checks a ledger before it is written to PostgreSQL, so an import fails with
// a readable report instead of a constraint error halfway through. Mirrors
// the database constraints in ./migrations.

export interface Issue {
	table: string;
	id: string;
	problem: string;
}

const VIS = new Set(['members', 'gm']);

export function validateLedger(data: LedgerData): Issue[] {
	const issues: Issue[] = [];
	const add = (table: string, id: unknown, problem: string) => issues.push({ table, id: String(id), problem });

	for (const spec of TABLES) {
		const seen = new Set<string>();
		for (const row of spec.rows(data)) {
			const k = keyOf(spec, row);
			if (spec.key.some((c) => row[c] === undefined || row[c] === null || row[c] === '')) add(spec.table, k, `missing ${spec.key.join(', ')}`);
			else if (seen.has(k)) add(spec.table, k.replace('\u0000', ' / '), 'duplicate key');
			seen.add(k);
			if ('visibility' in row && !VIS.has(String(row.visibility))) add(spec.table, k, `visibility "${row.visibility}" is not members or gm`);
		}
	}

	const users = new Set(data.users.map((u) => u.id));
	const campaigns = new Set(data.campaigns.map((c) => c.id));
	const entryCampaign = new Map(data.entries.map((e) => [e.id, e.campaignId]));
	const eras = new Set((data.timelineEras ?? []).map((e) => e.id));
	const webhooks = new Set((data.webhooks ?? []).map((w) => w.id));

	const entryIn = (table: string, id: string, campaignId: string, field: string, target: string | null | undefined, optional = false) => {
		if (target === null || target === undefined || target === '') {
			if (!optional) add(table, id, `${field} is empty`);
			return;
		}
		const c = entryCampaign.get(target);
		if (c === undefined) add(table, id, `${field} points at missing entry ${target}`);
		else if (c !== campaignId) add(table, id, `${field} points at entry ${target} in another campaign`);
	};
	const campaignOk = (table: string, id: string, campaignId: string) => {
		if (!campaigns.has(campaignId)) add(table, id, `campaign ${campaignId} does not exist`);
	};

	for (const c of data.campaigns) {
		if (!/^[a-z0-9][a-z0-9-]*$/.test(c.slug ?? '')) add('campaigns', c.id, `slug "${c.slug}" is not lowercase letters, digits and dashes`);
		const seen = new Set<string>();
		for (const m of c.members ?? []) {
			if (!users.has(m.userId)) add('campaign_members', `${c.id} / ${m.userId}`, 'member is not a known user');
			if (m.role !== 'gm' && m.role !== 'player') add('campaign_members', `${c.id} / ${m.userId}`, `role "${m.role}" is not gm or player`);
			if (seen.has(m.userId)) add('campaign_members', `${c.id} / ${m.userId}`, 'user listed twice');
			seen.add(m.userId);
		}
	}
	for (const e of data.entries) campaignOk('entries', e.id, e.campaignId);
	for (const p of data.entryPlaces ?? []) {
		if (!entryCampaign.has(p.entryId)) add('entry_places', `${p.entryId} / ${p.locationId}`, `missing entry ${p.entryId}`);
		if (!entryCampaign.has(p.locationId)) add('entry_places', `${p.entryId} / ${p.locationId}`, `missing location ${p.locationId}`);
	}
	for (const n of data.gmNotes ?? []) if (!entryCampaign.has(n.entryId)) add('gm_notes', n.entryId, 'note for a missing entry');
	for (const b of data.bookmarks ?? []) {
		const id = `${b.userId} / ${b.entryId}`;
		if (!users.has(b.userId)) add('bookmarks', id, 'unknown user');
		campaignOk('bookmarks', id, b.campaignId);
		entryIn('bookmarks', id, b.campaignId, 'entryId', b.entryId);
	}
	for (const t of data.themes ?? []) campaignOk('campaign_themes', t.campaignId, t.campaignId);
	for (const r of data.relations ?? []) {
		campaignOk('relations', r.id, r.campaignId);
		entryIn('relations', r.id, r.campaignId, 'fromId', r.fromId);
		entryIn('relations', r.id, r.campaignId, 'toId', r.toId);
	}
	for (const k of data.propertyKits ?? []) campaignOk('property_kits', k.id, k.campaignId);
	for (const p of data.properties ?? []) {
		campaignOk('entry_properties', p.id, p.campaignId);
		entryIn('entry_properties', p.id, p.campaignId, 'entryId', p.entryId);
	}
	for (const r of data.reminders ?? []) {
		campaignOk('reminders', r.id, r.campaignId);
		entryIn('reminders', r.id, r.campaignId, 'calendarId', r.calendarId);
		entryIn('reminders', r.id, r.campaignId, 'entryId', r.entryId, true);
	}
	for (const e of data.timelineEras ?? []) {
		campaignOk('timeline_eras', e.id, e.campaignId);
		entryIn('timeline_eras', e.id, e.campaignId, 'timelineId', e.timelineId);
	}
	for (const e of data.timelineElements ?? []) {
		campaignOk('timeline_elements', e.id, e.campaignId);
		entryIn('timeline_elements', e.id, e.campaignId, 'timelineId', e.timelineId);
		entryIn('timeline_elements', e.id, e.campaignId, 'entryId', e.entryId, true);
		if (e.eraId && !eras.has(e.eraId)) add('timeline_elements', e.id, `eraId points at missing era ${e.eraId}`);
	}
	for (const w of data.webhooks ?? []) campaignOk('webhooks', w.id, w.campaignId);
	for (const d of data.webhookDeliveries ?? []) {
		campaignOk('webhook_deliveries', d.id, d.campaignId);
		if (!webhooks.has(d.webhookId)) add('webhook_deliveries', d.id, `webhook ${d.webhookId} does not exist`);
		if (!['pending', 'success', 'failed'].includes(d.state)) add('webhook_deliveries', d.id, `state "${d.state}" is not valid`);
	}
	return issues;
}
