import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/store';
import { VIEWER_COOKIE } from '#lib/server/viewer';

// Demo-only "sign in as" switch. Stay on the same page: anything the new
// viewer may not open answers 404, the same as a page that doesn't exist.
export const POST = async ({ request, cookies }) => {
	const form = await request.formData();
	const data = db();
	const user = data.users.find((u) => u.id === form.get('viewer'));
	if (user) cookies.set(VIEWER_COOKIE, user.id, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 });
	const from = String(form.get('from') ?? '/');
	const campaignHome = from.match(/^\/c\/[a-z0-9-]+/i)?.[0];
	// back to the campaign's front page: an entry the new viewer can't see would be a dead end
	redirect(303, /^\/(admin)(\/[a-z0-9/_-]*)?$/i.test(from) ? from : (campaignHome ?? '/'));
};
