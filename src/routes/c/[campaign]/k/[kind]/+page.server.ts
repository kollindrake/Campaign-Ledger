import { error } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { campaignContext } from '#lib/server/context';
import { calendarViews, listByKind } from '#lib/server/views';
import type { EntryKind } from '#lib/types';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!(params.kind in KINDS)) error(404, 'Not found');
	const kind = params.kind as EntryKind;
	const rows = listByKind(data, viewer, campaign, kind);
	return { kind, rows, calendars: kind === 'calendar' ? calendarViews(data, viewer, campaign, 6) : [] };
};
