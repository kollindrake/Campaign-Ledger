import { redirect } from '@sveltejs/kit';
import { campaignBase } from '#lib/server/instance';
import { db } from '#lib/server/store';

// The world explorer became Campaign Settings → Directory Manager.
export const load = () => redirect(308, `${campaignBase(db())}/configuration/structure/directories`);
