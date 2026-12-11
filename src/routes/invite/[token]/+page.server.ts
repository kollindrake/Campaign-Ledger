import { fail, redirect } from '@sveltejs/kit';
import { roleIn } from '#lib/server/access';
import {
	acceptCampaignInvite,
	findActiveInvite,
	registerUser,
	setJoinedCampaignNotice,
	setSessionCookie
} from '#lib/server/auth';

export const load = ({ params, locals }) => {
	const found = findActiveInvite(params.token);
	if (!found) {
		return {
			valid: false as const,
			token: params.token,
			viewer: locals.viewer ? { id: locals.viewer.id, name: locals.viewer.name } : null
		};
	}

	const alreadyMember = locals.viewer ? Boolean(roleIn(found.campaign, locals.viewer)) : false;
	return {
		valid: true as const,
		token: params.token,
		alreadyMember,
		viewer: locals.viewer ? { id: locals.viewer.id, name: locals.viewer.name } : null,
		campaign: {
			slug: found.campaign.slug,
			name: found.campaign.name,
			tagline: found.campaign.tagline
		}
	};
};

export const actions = {
	accept: async ({ params, locals, cookies }) => {
		if (!locals.viewer) {
			redirect(303, `/login?next=${encodeURIComponent(`/invite/${params.token}`)}`);
		}
		const joined = acceptCampaignInvite(params.token, locals.viewer.id);
		if (!joined) {
			return fail(400, { message: 'This invite link is no longer valid or has already been used.' });
		}
		setJoinedCampaignNotice(cookies, joined.name);
		redirect(303, `/c/${joined.slug}`);
	},

	signupAndJoin: async ({ params, request, cookies }) => {
		const found = findActiveInvite(params.token);
		if (!found) {
			return fail(400, { message: 'This invite link is no longer valid or has already been used.' });
		}

		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const email = String(form.get('email') ?? '').trim();
		const password = String(form.get('password') ?? '');

		const reg = registerUser({ name, email, password });
		if (!reg.ok) {
			return fail(400, { message: reg.message, name, email });
		}

		const joined = acceptCampaignInvite(params.token, reg.user.id);
		setSessionCookie(cookies, reg.user.id);
		if (joined) {
			setJoinedCampaignNotice(cookies, joined.name);
		}
		redirect(303, joined ? `/c/${joined.slug}` : '/');
	}
};
