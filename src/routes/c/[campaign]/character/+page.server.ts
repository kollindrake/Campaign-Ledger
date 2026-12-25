import { isStaff, may } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { hasMockWorld, MOCK_NOTICE, MOCK_WORLD, mockCharacterFor, mockLinks } from '#lib/server/foundry-mock';

// My Character: read-only. The character always belongs to the signed-in
// viewer; no URL or query parameter selects another player's character.
// (`?state=` only switches the sample sync status for visual review.)
export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	// In the Appearance editor's preview a GM sees a sample character, so the
	// character and inventory selectors can be styled.
	const sampleForGm = may(viewer, campaign, 'manage_campaign') && url.searchParams.get('appearance') === 'draft';
	const sampleUser = sampleForGm ? data.users.find((u) => u.id === mockLinks(campaign).find((l) => l.status === 'ok')?.userId) : undefined;
	const character = mockCharacterFor(data, campaign, sampleUser ?? viewer, url.searchParams.get('state'));
	return {
		role: sampleUser || !isStaff(data, viewer) ? ('player' as const) : ('gm' as const),
		mock: MOCK_NOTICE,
		connected: hasMockWorld(campaign),
		world: hasMockWorld(campaign) ? { title: MOCK_WORLD.worldTitle, system: MOCK_WORLD.systemTitle } : null,
		character
	};
};
