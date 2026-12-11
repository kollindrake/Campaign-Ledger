import { fail, redirect } from '@sveltejs/kit';
import { authenticateUser, safeNextPath, setSessionCookie } from '#lib/server/auth';
import { DEMO_PASSWORD } from '#lib/server/seed';

export const load = ({ locals, url }) => {
	const next = safeNextPath(url.searchParams.get('next'));
	if (locals.viewer) redirect(303, next);
	return { next, demoPassword: DEMO_PASSWORD };
};

export const actions = {
	default: async ({ request, cookies }) => {
		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim();
		const password = String(form.get('password') ?? '');
		const next = safeNextPath(String(form.get('next') ?? '/'));

		const result = authenticateUser(email, password);
		if (!result.ok) {
			return fail(400, { message: result.message, email, next });
		}

		setSessionCookie(cookies, result.user.id);
		redirect(303, next);
	}
};
