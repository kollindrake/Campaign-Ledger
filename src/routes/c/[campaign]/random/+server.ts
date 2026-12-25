import { error, redirect } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { findVisibleBlock, homeContext, homepageDraft, publishedHomepage, randomPool } from '#lib/server/homepage';
import { may } from '#lib/server/access';
import { entryKey } from '#lib/entry-url';

// Opens a random entry the viewer can see. With ?block=<id>, the Random entry
// block's restrictions (kinds, tags) apply. ?not=<id> avoids repeating the
// entry the reader is on.
export const GET = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const hidden = may(viewer, campaign, 'view_hidden');
	const drafts = may(viewer, campaign, 'manage_campaign');
	const blockId = url.searchParams.get('block');
	let block = null;
	if (blockId) {
		const layout = (drafts && homepageDraft(campaign, viewer.id)) || publishedHomepage(campaign);
		block = findVisibleBlock(layout, blockId, hidden) ?? findVisibleBlock(publishedHomepage(campaign), blockId, hidden);
		if (!block || block.type !== 'randomEntry') block = null;
	}
	const not = url.searchParams.get('not');
	let pool = randomPool(homeContext(data, viewer, campaign), block);
	if (pool.length > 1 && not) pool = pool.filter((e) => e.id !== not);
	if (!pool.length) error(404, 'There is no entry to show yet.');
	const pick = pool[Math.floor(Math.random() * pool.length)];
	redirect(303, `/c/${campaign.slug}/e/${entryKey(pick)}`);
};
