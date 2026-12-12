import type { Campaign, User } from '#lib/types';
import { can, systemRoleOf } from '../auth/permissions';
import { audit } from '../auth/accounts';
import { changed, mutate } from '../store';

// Who may import data (Campaign Settings → Data Management).
//
// Campaign Owner         always.
// Game Master            always (within their campaign content rights).
// Assistant Game Master  only when a Game Master turns it on for the campaign
//                        (Import History → Access); off by default.
// Player                 never.
//
// A Game Master previewing as a player gets nothing: `role` is the campaign
// role for this request (roleIn). Every load, action and endpoint checks this
// on the server; hiding the menu is only navigation.

export function importSettings(campaign: Campaign) {
	return { assistantGameMasters: campaign.imports?.assistantGameMasters ?? false };
}

export function canImport(viewer: User, campaign: Campaign, role: 'gm' | 'player' | null): boolean {
	if (role !== 'gm' || !can(viewer, 'content.manage')) return false;
	const r = systemRoleOf(viewer);
	if (r === 'campaign_owner' || r === 'game_master') return true;
	if (r === 'assistant_game_master') return importSettings(campaign).assistantGameMasters;
	return false;
}

/** May change who can import (the Assistant Game Master switch): Owners and Game Masters. */
export function canManageImportAccess(viewer: User, role: 'gm' | 'player' | null): boolean {
	return role === 'gm' && can(viewer, 'system.configure');
}

/** Turn importing on or off for Assistant Game Masters in this campaign (audited). */
export function setImportAccess(campaignId: string, viewer: User, assistantGameMasters: boolean) {
	mutate(
		(d) => {
			const c = d.campaigns.find((x) => x.id === campaignId)!;
			if ((c.imports?.assistantGameMasters ?? false) === assistantGameMasters) return;
			c.imports = { ...(c.imports ?? {}), assistantGameMasters };
			changed('campaigns', c);
			audit(d, {
				actor: viewer,
				action: 'import.access-changed',
				targetName: c.name,
				detail: assistantGameMasters ? 'Assistant Game Masters may import data' : 'Assistant Game Masters may not import data'
			});
		},
		{ tracked: 'import access' }
	);
}
