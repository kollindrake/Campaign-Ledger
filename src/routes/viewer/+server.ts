import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/store';
import { VIEWER_COOKIE } from '#lib/server/viewer';
import { campaignsFor } from '#lib/server/access';

// Demo-only "sign in as" switch.
export const POST = async ({ request, cookies }) => {
	const form = await request.formData();
	const data = db();
	const user = data.users.find((u) => u.id === form.get('viewer'));
	if (user) cookies.set(VIEWER_COOKIE, user.id, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 });
	const from = String(form.get('from') ?? '/');
	// Stay in the same campaign when the new viewer belongs to it; otherwise go home.
	const slug = from.match(/^\/c\/([^/]+)/)?.[1];
	const keep = user && slug && campaignsFor(data, user).some((c) => c.slug === slug);
	// World pages and world administration answer 404 to anyone without access, so stay on them.
	if (/^\/(worlds|admin)(\/[a-z0-9/_-]*)?$/i.test(from)) redirect(303, from);
	redirect(303, keep ? `/c/${slug}` : '/');
};
