import { redirect } from '@sveltejs/kit';
import { campaignBase } from '#lib/server/instance';
import { db } from '#lib/server/store';

// No worlds or campaigns to create here: one deployment is one campaign.
// The knowledge base is managed in Campaign settings → Directory Manager.
export const load = () => redirect(308, `${campaignBase(db())}/configuration/structure/directories`);
