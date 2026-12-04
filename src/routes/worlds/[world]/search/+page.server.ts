import { redirect } from '@sveltejs/kit';
import { campaignBase } from '#lib/server/instance';
import { db } from '#lib/server/store';

// World search is the campaign search now (it covers the same entries).
export const load = ({ url }) => redirect(308, `${campaignBase(db())}/search${url.search}`);
