import { fail } from '@sveltejs/kit';
import { MOCK_CODES, MOCK_NOTICE, MOCK_WORLD, mockVerifyClaim } from '#lib/server/foundry-mock';
import { db } from '#lib/server/store';

// Player signup: account details, the GM's invitation (which names the
// campaign) and the Foundry Actor ID it was issued for.
// SAMPLE ONLY: validates and reports the outcome; no account is created.
export const load = () => ({ mock: MOCK_NOTICE, sample: MOCK_CODES, campaignName: MOCK_WORLD.worldTitle });

export const actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const values = {
			name: String(form.get('name') ?? '').trim(),
			handle: String(form.get('handle') ?? '').trim().toLowerCase(),
			code: String(form.get('code') ?? ''),
			actorId: String(form.get('actorId') ?? '')
		};
		const password = String(form.get('password') ?? '');
		const errors: Record<string, string> = {};
		if (!values.name) errors.name = 'Enter the name other players will see.';
		if (!/^[a-z0-9._-]{3,24}$/.test(values.handle)) errors.handle = 'Use 3–24 letters, numbers, dots, dashes or underscores.';
		else if (db().users.some((u) => u.handle === values.handle)) errors.handle = 'That username is taken.';
		if (password.length < 10) errors.password = 'Use at least 10 characters.';
		if (Object.keys(errors).length) return fail(400, { values, errors, claim: null });

		const claim = mockVerifyClaim(values.code, values.actorId, { requireCode: true });
		if (!claim.ok) return fail(400, { values, errors, claim });
		return { values, created: { name: values.name, character: claim.characterName, campaign: claim.worldTitle } };
	}
};
