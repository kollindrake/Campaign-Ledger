import { error, fail } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { campaignContext } from '#lib/server/context';
import { may, mayAnywhere, mayRestore } from '#lib/server/access';
import { restoreEntry } from '#lib/server/entries';
import { applyKitToEntries, kitsFor } from '#lib/server/properties';
import { calendarViews, listByKind } from '#lib/server/views';
import type { EntryKind } from '#lib/types';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!(params.kind in KINDS)) error(404, 'Not found');
	const kind = params.kind as EntryKind;
	const rows = listByKind(data, viewer, campaign, kind);
	return {
		kind,
		rows,
		calendars: kind === 'calendar' ? calendarViews(data, viewer, campaign, 6) : [],
		isGm: mayAnywhere(viewer, campaign, 'edit_entries'),
		canCreate: mayAnywhere(viewer, campaign, 'create_entries'),
		canManageKits: may(viewer, campaign, 'manage_structure'),
		kits: mayAnywhere(viewer, campaign, 'edit_entries') ? kitsFor(data, viewer, campaign, kind).map((k) => ({ id: k.id, name: k.name })) : [],
		deleted: data.entries
			.filter((e) => e.kind === kind && e.deletedAt && mayRestore(viewer, campaign, e))
			.sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
			.slice(0, 10)
			.map((e) => ({ id: e.id, name: e.name, deletedAt: e.deletedAt! }))
	};
};

export const actions = {
	applyKit: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!mayAnywhere(viewer, campaign, 'edit_entries')) return fail(404);
		const form = await request.formData();
		const r = applyKitToEntries(data, campaign, viewer, String(form.get('kitId') ?? ''), form.getAll('ids').map(String), form.get('replace') === 'on');
		if ('error' in r) return fail(400, { kitError: r.error });
		return { kitApplied: r };
	},
	restore: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		const id = String((await request.formData()).get('id') ?? '');
		const entry = data.entries.find((e) => e.id === id);
		if (!entry || !mayRestore(viewer, campaign, entry)) return fail(404);
		return restoreEntry(campaign, viewer, id) ? { restored: id } : fail(404);
	}
};
