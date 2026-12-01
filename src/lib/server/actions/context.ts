import type { RequestEvent } from '@sveltejs/kit';
import { canView, roleIn } from '../access';
import { campaignContext } from '../context';

export type EntryEvent = RequestEvent<{ campaign: string; id: string }>;

/** Campaign, viewer and the entry from the URL, or null when the viewer can't see it (answered as 404). */
export function entryContext(ev: EntryEvent) {
	const ctx = campaignContext(ev.params.campaign, ev.locals.viewer);
	const entry = ctx.data.entries.find((e) => e.id === ev.params.id);
	if (!entry || !canView(ctx.viewer, ctx.campaign, entry)) return null;
	return { ...ctx, entry, gm: roleIn(ctx.campaign, ctx.viewer) === 'gm' };
}
