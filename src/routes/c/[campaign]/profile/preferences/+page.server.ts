import { campaignContext } from '#lib/server/context';
import { mutate } from '#lib/server/store';

// Your account → Preferences: how sign-in behaves for you.
export const load = ({ params, locals }) => {
	campaignContext(params.campaign, locals.viewer);
	const p = locals.user!.preferences ?? {};
	return { prefs: { staySignedIn: p.staySignedIn !== false, signInAlerts: p.signInAlerts !== false } };
};

export const actions = {
	default: async (event) => {
		campaignContext(event.params.campaign, event.locals.viewer);
		const form = await event.request.formData();
		const me = event.locals.user!;
		mutate((d) => {
			const u = d.users.find((x) => x.id === me.id);
			if (u) u.preferences = { ...u.preferences, staySignedIn: form.get('staySignedIn') === 'on', signInAlerts: form.get('signInAlerts') === 'on' };
		});
		return { saved: 'Preferences saved. Sign-in preferences apply from your next sign-in.' };
	}
};
