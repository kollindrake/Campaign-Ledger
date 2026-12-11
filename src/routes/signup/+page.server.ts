import { fail, redirect } from '@sveltejs/kit';
import { registerUser, safeNextPath, setSessionCookie } from '#lib/server/auth';

export const load = ({ locals, url }) => {
	const next = safeNextPath(url.searchParams.get('next'));
	if (locals.viewer) redirect(303, next);
	return { next };
};

export const actions = {
	default: async ({ request, cookies }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const email = String(form.get('email') ?? '').trim();
		const password = String(form.get('password') ?? '');
		const next = safeNextPath(String(form.get('next') ?? '/'));

		const result = registerUser({ name, email, password });
		if (!result.ok) {
			return fail(400, { message: result.message, name, email, next });
		}

		setSessionCookie(cookies, result.user.id);
		redirect(303, next);
	}
};
