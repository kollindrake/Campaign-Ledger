import { fail } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { hasMockWorld, MOCK_CODES, MOCK_NOTICE, MOCK_WORLD, mockCharacterFor, mockVerifyClaim } from '#lib/server/foundry-mock';

// Link or change the player's character. Same authorization as signup: a
// GM-issued, single-use invitation bound to this campaign and actor.
// SAMPLE ONLY: the action returns the outcome without saving anything.
export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const current = mockCharacterFor(data, campaign, viewer);
	return {
		mock: MOCK_NOTICE,
		connected: hasMockWorld(campaign),
		worldTitle: MOCK_WORLD.worldTitle,
		current: current ? { name: current.sheet.name } : null,
		sample: MOCK_CODES
	};
};

export const actions = {
	default: async ({ params, locals, request }) => {
		campaignContext(params.campaign, locals.viewer);
		const form = await request.formData();
		const code = String(form.get('code') ?? '');
		const actorId = String(form.get('actorId') ?? '');
		const result = mockVerifyClaim(code, actorId, { requireCode: true });
		if (!result.ok) return fail(400, { code, actorId, error: result });
		return { code, actorId, linked: result.characterName };
	}
};
