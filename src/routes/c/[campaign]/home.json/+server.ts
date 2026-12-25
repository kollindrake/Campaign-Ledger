import { error, json } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { collectionEntries, findVisibleBlock, homeContext, homepageDraft, pageOf, publishedHomepage } from '#lib/server/homepage';
import { may } from '#lib/server/access';
import type { EntryKind } from '#lib/types';
import { userName } from '#lib/server/views';

// "Show more" for homepage collections: the next page of cards for one block.
// The block is looked up in the stored layout (never taken from the request),
// so a viewer can only page through what that block already shows them.
export const GET = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const hidden = may(viewer, campaign, 'view_hidden');
	const drafts = may(viewer, campaign, 'manage_campaign');
	const layout = (drafts && url.searchParams.get('homepage') === 'draft' && homepageDraft(campaign, viewer.id)) || publishedHomepage(campaign);
	const block = findVisibleBlock(layout, url.searchParams.get('block') ?? '', hidden);
	if (!block) error(404, 'Not found');
	const page = Math.max(0, Math.min(1000, Number(url.searchParams.get('page')) || 0));
	const ctx = homeContext(data, viewer, campaign);
	if (block.type === 'entryDirectory') {
		const kind = url.searchParams.get('kind') as EntryKind;
		if (!(block.settings.kinds as EntryKind[]).includes(kind)) error(404, 'Not found');
		const size = Number(block.settings.perGroup) || 8;
		const list = ctx.visible.filter((e) => e.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
		return json(pageOf(ctx, list, page, size));
	}
	const pageable = ['entryGallery', 'entryList', 'characterPortraits', 'recentUpdated', 'recentCreated', 'relatedEntries'];
	if (!pageable.includes(block.type)) error(404, 'Not found');
	const size = Number(block.settings.limit) || 6;
	const sub =
		block.type === 'characterPortraits'
			? (e: (typeof ctx.visible)[number]) =>
					block.settings.showPlayer && e.character?.role === 'pc' ? `Played by ${userName(data, e.character.playerId) ?? 'nobody yet'}` : (e.character?.title ?? null)
			: undefined;
	return json(pageOf(ctx, collectionEntries(ctx, block), page, size, sub));
};
