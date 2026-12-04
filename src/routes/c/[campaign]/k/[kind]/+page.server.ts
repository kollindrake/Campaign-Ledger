import { error, fail } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { campaignContext } from '#lib/server/context';
import { inScope } from '#lib/server/access';
import { isGm, restoreEntry } from '#lib/server/entries';
import { applyKitToEntries, kitsFor } from '#lib/server/properties';
import { calendarViews, listByKind } from '#lib/server/views';
import type { EntryKind } from '#lib/types';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!(params.kind in KINDS)) error(404, 'Not found');
	const kind = params.kind as EntryKind;
	const rows = listByKind(data, viewer, campaign, kind);
	const gm = isGm(campaign, viewer);
	return {
		kind,
		rows,
		calendars: kind === 'calendar' ? calendarViews(data, viewer, campaign, 6) : [],
		isGm: gm,
		kits: gm ? kitsFor(data, viewer, campaign, kind).map((k) => ({ id: k.id, name: k.name })) : [],
		deleted: gm
			? data.entries
					.filter((e) => inScope(e, campaign) && e.kind === kind && e.deletedAt)
					.sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
					.slice(0, 10)
					.map((e) => ({ id: e.id, name: e.name, deletedAt: e.deletedAt! }))
			: []
	};
};

export const actions = {
	applyKit: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!isGm(campaign, viewer)) return fail(404);
		const form = await request.formData();
		const r = applyKitToEntries(data, campaign, viewer, String(form.get('kitId') ?? ''), form.getAll('ids').map(String), form.get('replace') === 'on');
		if ('error' in r) return fail(400, { kitError: r.error });
		return { kitApplied: r };
	},
	restore: async ({ params, locals, request }) => {
		const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!isGm(campaign, viewer)) return fail(404);
		const id = String((await request.formData()).get('id') ?? '');
		return restoreEntry(campaign, viewer, id) ? { restored: id } : fail(404);
	}
};
