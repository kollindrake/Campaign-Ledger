import { redirect } from '@sveltejs/kit';
import { campaignBase } from '#lib/server/instance';
import { db } from '#lib/server/store';

// The world's pages now live in the campaign: its World section.
export const load = () => redirect(308, `${campaignBase(db())}/w`);
