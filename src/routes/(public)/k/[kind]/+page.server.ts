import { error } from '@sveltejs/kit';
import { PUBLIC_VIEWER } from '#lib/server/access';
import { publicCampaign } from '#lib/server/public-site';
import { db } from '#lib/server/store';
import { listByKind } from '#lib/server/views';
import { KINDS } from '#lib/nav';
import type { EntryKind } from '#lib/types';

// Published entries of one kind. A kind with none answers 404, like one that doesn't exist.
export const load = ({ params }) => {
	const data = db();
	const campaign = publicCampaign(data);
	if (!campaign || !Object.hasOwn(KINDS, params.kind)) error(404, 'Not found');
	const kind = params.kind as EntryKind;
	const rows = listByKind(data, PUBLIC_VIEWER, campaign, kind);
	if (!rows.length) error(404, 'Not found');
	return { kind, rows };
};
