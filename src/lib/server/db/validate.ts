import { EVERYONE_ID, isPermission } from '#lib/permissions';
import { isAccountType } from '../auth/roles';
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
	const worlds = new Set((data.worlds ?? []).map((w) => w.id));
	const campaignWorld = new Map(data.campaigns.map((c) => [c.id, c.worldId]));
	const entryById = new Map(data.entries.map((e) => [e.id, e]));
	const dirById = new Map((data.directories ?? []).map((d) => [d.id, d]));
	const eras = new Set((data.timelineEras ?? []).map((e) => e.id));
	const webhooks = new Set((data.webhooks ?? []).map((w) => w.id));

	/** world exists; campaign (when set) exists and belongs to that world */
	const scopeOk = (table: string, id: string, worldId: string, campaignId: string | null, campaignRequired = false) => {
		if (!worlds.has(worldId)) add(table, id, `world ${worldId} does not exist`);
		if (campaignId === null || campaignId === undefined) {
			if (campaignRequired) add(table, id, 'campaign is empty');
			return;
		}
		const w = campaignWorld.get(campaignId);
		if (w === undefined) add(table, id, `campaign ${campaignId} does not exist`);
		else if (w !== worldId) add(table, id, `campaign ${campaignId} belongs to another world`);
	};
	const campaignOk = (table: string, id: string, campaignId: string) => {
		if (!campaignWorld.has(campaignId)) add(table, id, `campaign ${campaignId} does not exist`);
	};
	/**
	 * The entry exists in the same world, and a campaign row never points at
	 * another campaign's entry (world-level entries are fine from anywhere).
	 */
	const entryIn = (table: string, id: string, worldId: string, campaignId: string | null, field: string, target: string | null | undefined, optional = false) => {
		if (target === null || target === undefined || target === '') {
			if (!optional) add(table, id, `${field} is empty`);
			return;
		}
		const e = entryById.get(target);
		if (!e) add(table, id, `${field} points at missing entry ${target}`);
		else if (e.worldId !== worldId) add(table, id, `${field} points at entry ${target} in another world`);
		else if (e.campaignId && e.campaignId !== campaignId) add(table, id, `${field} points at entry ${target} of another campaign`);
	};

	for (const w of data.worlds ?? []) {
		if (!/^[a-z0-9][a-z0-9-]*$/.test(w.slug ?? '')) add('worlds', w.id, `slug "${w.slug}" is not lowercase letters, digits and dashes`);
		const seen = new Set<string>();
		for (const m of w.members ?? []) {
			if (!users.has(m.userId)) add('world_members', `${w.id} / ${m.userId}`, 'member is not a known user');
			if (!['owner', 'gm', 'member'].includes(m.role)) add('world_members', `${w.id} / ${m.userId}`, `role "${m.role}" is not owner, gm or member`);
			if (seen.has(m.userId)) add('world_members', `${w.id} / ${m.userId}`, 'user listed twice');
			seen.add(m.userId);
		}
	}
	for (const c of data.campaigns) {
		if (!/^[a-z0-9][a-z0-9-]*$/.test(c.slug ?? '')) add('campaigns', c.id, `slug "${c.slug}" is not lowercase letters, digits and dashes`);
		if (!worlds.has(c.worldId)) add('campaigns', c.id, `world ${c.worldId} does not exist`);
		const seen = new Set<string>();
		for (const m of c.members ?? []) {
			if (!users.has(m.userId)) add('campaign_members', `${c.id} / ${m.userId}`, 'member is not a known user');
			if (m.role !== 'gm' && m.role !== 'player') add('campaign_members', `${c.id} / ${m.userId}`, `role "${m.role}" is not gm or player`);
			if (seen.has(m.userId)) add('campaign_members', `${c.id} / ${m.userId}`, 'user listed twice');
			seen.add(m.userId);
		}
	}
	const dirSlugs = new Set<string>();
	for (const d of data.directories ?? []) {
		if (!worlds.has(d.worldId)) add('directories', d.id, `world ${d.worldId} does not exist`);
		if (!/^[a-z0-9][a-z0-9-]*$/.test(d.slug ?? '')) add('directories', d.id, `slug "${d.slug}" is not lowercase letters, digits and dashes`);
		const k = `${d.worldId}/${d.slug}`;
		if (dirSlugs.has(k)) add('directories', d.id, `slug "${d.slug}" is used twice in the world`);
		dirSlugs.add(k);
		if (d.parentId) {
			const p = dirById.get(d.parentId);
			if (!p) add('directories', d.id, `parent ${d.parentId} does not exist`);
			else if (p.worldId !== d.worldId) add('directories', d.id, 'parent is in another world');
		}
		// a loop would make the tree endless
		let c = d;
		for (let n = 0; c?.parentId; n++) {
			if (c.parentId === d.id || n > 1000) {
				add('directories', d.id, 'is inside itself');
				break;
			}
			c = dirById.get(c.parentId)!;
		}
	}
	const pageSlugs = new Set<string>();
	for (const e of data.entries) {
		scopeOk('entries', e.id, e.worldId, e.campaignId);
		const k = `${e.worldId}/${e.slug}`;
		if (!e.slug) add('entries', e.id, 'slug is empty');
		else if (pageSlugs.has(k)) add('entries', e.id, `slug "${e.slug}" is used twice in the world`);
		pageSlugs.add(k);
		if (e.directoryId) {
			const d = dirById.get(e.directoryId);
			if (!d) add('entries', e.id, `directory ${e.directoryId} does not exist`);
			else if (d.worldId !== e.worldId) add('entries', e.id, 'directory is in another world');
		}
		if (e.parentId) {
			const p = entryById.get(e.parentId);
			if (!p) add('entries', e.id, `parent page ${e.parentId} does not exist`);
			else if (p.worldId !== e.worldId) add('entries', e.id, 'parent page is in another world');
			else if (e.parentId === e.id) add('entries', e.id, 'is its own parent');
		}
	}
	for (const r of data.slugRedirects ?? []) if (!worlds.has(r.worldId)) add('slug_redirects', `${r.worldId} / ${r.slug}`, `world ${r.worldId} does not exist`);
	for (const p of data.entryPlaces ?? []) {
		if (!entryById.has(p.entryId)) add('entry_places', `${p.entryId} / ${p.locationId}`, `missing entry ${p.entryId}`);
		if (!entryById.has(p.locationId)) add('entry_places', `${p.entryId} / ${p.locationId}`, `missing location ${p.locationId}`);
	}
	for (const n of data.gmNotes ?? []) if (!entryById.has(n.entryId)) add('gm_notes', n.entryId, 'note for a missing entry');
	for (const b of data.bookmarks ?? []) {
		const id = `${b.userId} / ${b.entryId}`;
		if (!users.has(b.userId)) add('bookmarks', id, 'unknown user');
		campaignOk('bookmarks', id, b.campaignId);
		entryIn('bookmarks', id, campaignWorld.get(b.campaignId) ?? '', b.campaignId, 'entryId', b.entryId);
	}
	for (const t of data.themes ?? []) campaignOk('campaign_themes', t.campaignId, t.campaignId);
	const templates = new Map((data.templates ?? []).map((t) => [t.id, t]));
	for (const t of data.templates ?? []) if (!worlds.has(t.worldId)) add('page_templates', t.id, `world ${t.worldId} does not exist`);
	for (const e of data.entries ?? [])
		if (e.templateId) {
			const t = templates.get(e.templateId);
			if (!t) add('entries', e.id, `template ${e.templateId} does not exist`);
			else if (t.worldId !== e.worldId) add('entries', e.id, 'template is in another world');
		}
	for (const r of data.revisions ?? []) {
		const e = entryById.get(r.entryId);
		if (!e) add('revisions', r.id, `page ${r.entryId} does not exist`);
		else if (e.worldId !== r.worldId) add('revisions', r.id, 'page is in another world');
	}
	const relTypes = new Map((data.relationshipTypes ?? []).map((t) => [t.id, t]));
	for (const t of data.relationshipTypes ?? []) if (!worlds.has(t.worldId)) add('relationship_types', t.id, `world ${t.worldId} does not exist`);
	for (const r of data.relations ?? []) {
		scopeOk('relations', r.id, r.worldId, r.campaignId);
		if (r.typeId) {
			const t = relTypes.get(r.typeId);
			if (!t) add('relations', r.id, `relationship type ${r.typeId} does not exist`);
			else if (t.worldId !== r.worldId) add('relations', r.id, 'relationship type is in another world');
		}
		entryIn('relations', r.id, r.worldId, r.campaignId, 'fromId', r.fromId);
		entryIn('relations', r.id, r.worldId, r.campaignId, 'toId', r.toId);
	}
	for (const k of data.propertyKits ?? []) campaignOk('property_kits', k.id, k.campaignId);
	for (const p of data.properties ?? []) {
		scopeOk('entry_properties', p.id, p.worldId, p.campaignId);
		entryIn('entry_properties', p.id, p.worldId, p.campaignId, 'entryId', p.entryId);
	}
	for (const r of data.reminders ?? []) {
		scopeOk('reminders', r.id, r.worldId, r.campaignId, true);
		entryIn('reminders', r.id, r.worldId, r.campaignId, 'calendarId', r.calendarId);
		entryIn('reminders', r.id, r.worldId, r.campaignId, 'entryId', r.entryId, true);
	}
	for (const e of data.timelineEras ?? []) {
		scopeOk('timeline_eras', e.id, e.worldId, e.campaignId);
		entryIn('timeline_eras', e.id, e.worldId, e.campaignId, 'timelineId', e.timelineId);
	}
	for (const e of data.timelineElements ?? []) {
		scopeOk('timeline_elements', e.id, e.worldId, e.campaignId);
		entryIn('timeline_elements', e.id, e.worldId, e.campaignId, 'timelineId', e.timelineId);
		entryIn('timeline_elements', e.id, e.worldId, e.campaignId, 'entryId', e.entryId, true);
		if (e.eraId && !eras.has(e.eraId)) add('timeline_elements', e.id, `eraId points at missing era ${e.eraId}`);
	}
	for (const w of data.webhooks ?? []) campaignOk('webhooks', w.id, w.campaignId);
	for (const d of data.webhookDeliveries ?? []) {
		campaignOk('webhook_deliveries', d.id, d.campaignId);
		if (!webhooks.has(d.webhookId)) add('webhook_deliveries', d.id, `webhook ${d.webhookId} does not exist`);
		if (!['pending', 'success', 'failed'].includes(d.state)) add('webhook_deliveries', d.id, `state "${d.state}" is not valid`);
	}
	// world maps (data version 13)
	const mapFolders = new Map((data.mapFolders ?? []).map((f) => [f.id, f]));
	for (const f of data.mapFolders ?? []) {
		if (!worlds.has(f.worldId)) add('map_folders', f.id, `world ${f.worldId} does not exist`);
		if (f.parentId) {
			const p = mapFolders.get(f.parentId);
			if (!p) add('map_folders', f.id, `parent ${f.parentId} does not exist`);
			else if (p.worldId !== f.worldId) add('map_folders', f.id, 'parent is in another world');
		}
	}
	const maps = new Map((data.maps ?? []).map((m) => [m.id, m]));
	for (const m of data.maps ?? []) {
		scopeOk('maps', m.id, m.worldId, m.campaignId);
		if (!['world', 'region', 'settlement', 'interior', 'dungeon', 'hex'].includes(m.kind)) add('maps', m.id, `kind "${m.kind}" is not valid`);
		if (m.folderId) {
			const f = mapFolders.get(m.folderId);
			if (!f) add('maps', m.id, `map category ${m.folderId} does not exist`);
			else if (f.worldId !== m.worldId) add('maps', m.id, 'map category is in another world');
		}
	}
	const markerCats = new Map((data.mapMarkerCategories ?? []).map((c) => [c.id, c]));
	for (const c of data.mapMarkerCategories ?? []) if (!worlds.has(c.worldId)) add('map_marker_categories', c.id, `world ${c.worldId} does not exist`);
	for (const mk of data.mapMarkers ?? []) {
		scopeOk('map_markers', mk.id, mk.worldId, mk.campaignId);
		const m = maps.get(mk.mapId);
		if (!m) add('map_markers', mk.id, `map ${mk.mapId} does not exist`);
		else if (m.worldId !== mk.worldId) add('map_markers', mk.id, 'map is in another world');
		if (mk.categoryId) {
			const c = markerCats.get(mk.categoryId);
			if (!c) add('map_markers', mk.id, `marker category ${mk.categoryId} does not exist`);
			else if (c.worldId !== mk.worldId) add('map_markers', mk.id, 'marker category is in another world');
		}
		entryIn('map_markers', mk.id, mk.worldId, mk.campaignId, 'entryId', mk.entryId, true);
	}
	// roles and directory permissions (data version 19)
	const roles = new Set((data.roles ?? []).map((r) => r.id));
	const positions = new Set<number>();
	if (!data.roles?.some((r) => r.id === EVERYONE_ID && r.position === 0)) add('roles', EVERYONE_ID, '@everyone is missing or not at position 0');
	for (const r of data.roles ?? []) {
		if (positions.has(r.position)) add('roles', r.id, `position ${r.position} is used twice`);
		positions.add(r.position);
		for (const p of r.permissions) if (!isPermission(p)) add('roles', r.id, `permission "${p}" is not valid`);
	}
	for (const d of data.directories ?? [])
		for (const o of d.permissions?.overrides ?? []) if (!(o.type === 'role' ? roles : users).has(o.id)) add('directories', d.id, `permission override for unknown ${o.type} ${o.id}`);
	// accounts (data version 10)
	const emails = new Set<string>();
	for (const u of data.users) {
		if (u.status && !['pending', 'active', 'suspended', 'disabled'].includes(u.status)) add('users', u.id, `status "${u.status}" is not valid`);
		if (u.accountType && !isAccountType(u.accountType)) add('users', u.id, `account type "${u.accountType}" is not valid`);
		for (const r of u.roleIds ?? []) if (!roles.has(r) || r === EVERYONE_ID) add('users', u.id, `role ${r} does not exist`);
		for (const p of [...(u.permissionOverrides?.allow ?? []), ...(u.permissionOverrides?.deny ?? [])]) if (!isPermission(p) || p === 'administrator') add('users', u.id, `permission override "${p}" is not valid`);
		for (const p of u.permissionOverrides?.allow ?? []) if (u.permissionOverrides!.deny.includes(p)) add('users', u.id, `permission "${p}" is both allowed and denied`);
		if (u.email) {
			const e = u.email.toLowerCase();
			if (emails.has(e)) add('users', u.id, `email ${e} is used by another account`);
			emails.add(e);
		}
	}
	const owners = data.users.filter((u) => u.accountType === 'master_user');
	if (owners.length > 1) add('users', owners[1].id, 'only one account can be the Master User');
	for (const c of data.credentials ?? []) if (!users.has(c.userId)) add('user_credentials', c.userId, 'unknown user');
	for (const i of data.invitations ?? []) {
		if (!users.has(i.userId)) add('invitations', i.id, 'unknown user');
		if (!['activate', 'reset'].includes(i.purpose)) add('invitations', i.id, `purpose "${i.purpose}" is not valid`);
	}
	for (const s of data.sessions ?? []) if (!users.has(s.userId)) add('auth_sessions', s.id.slice(0, 12), 'unknown user');
	for (const m of data.mfa ?? []) if (!users.has(m.userId)) add('user_mfa', m.userId, 'unknown user');
	for (const t of data.authThrottles ?? []) if (!/^(acct|ip):/.test(t.key)) add('auth_throttles', t.key.slice(0, 40), 'key must start with acct: or ip:');
	for (const s of data.securitySettings ?? []) if (s.id !== 'security') add('security_settings', String(s.id), 'id must be "security"');
	const campaignIds = new Set(data.campaigns.map((c) => c.id));
	for (const r of data.imports ?? []) if (!campaignIds.has(r.campaignId)) add('import_runs', r.id, `campaign ${r.campaignId} does not exist`);
	for (const p of data.importPresets ?? []) if (!campaignIds.has(p.campaignId)) add('import_presets', p.id, `campaign ${p.campaignId} does not exist`);
	return issues;
}
