import { redirect } from '@sveltejs/kit';
import { clearSessionCookie, endSession, SESSION_COOKIE } from '#lib/server/auth/sessions';

// Sign out: a form post (SvelteKit checks its origin), so a link can't sign anyone out.
export const POST = ({ cookies, url }) => {
	endSession(cookies.get(SESSION_COOKIE));
	clearSessionCookie(cookies, url);
	redirect(303, '/login?done=signedout');
};
