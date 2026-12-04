import { redirect } from '@sveltejs/kit';
import { campaignBase } from '#lib/server/instance';
import { db } from '#lib/server/store';

// Directory settings moved into Campaign settings → Directory Manager.
export const load = ({ params }) => redirect(308, `${campaignBase(db())}/configuration/structure/directories/${params.dirId}`);
