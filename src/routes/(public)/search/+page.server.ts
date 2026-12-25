import { error } from '@sveltejs/kit';
import { PUBLIC_VIEWER } from '#lib/server/access';
import { publicCampaign } from '#lib/server/public-site';
import { db } from '#lib/server/store';
import { search } from '#lib/server/views';

// Search over published entries only, in the text a visitor can read (see search in #lib/server/views).
export const load = ({ url }) => {
	const data = db();
	const campaign = publicCampaign(data);
	if (!campaign) error(404, 'Not found');
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	return { q, hits: q ? search(data, PUBLIC_VIEWER, campaign, q, 40).map((h) => ({ ref: h.ref, summary: h.summary })) : [] };
};
