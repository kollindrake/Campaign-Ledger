import { resolve } from '$app/paths';
import { redirect } from '@sveltejs/kit';
import { db, mutate } from '#lib/server/store';
import { audit } from '#lib/server/auth/accounts';
import { clientIp } from '#lib/server/auth/request';
import { clearSessionCookie, endSession, SESSION_COOKIE } from '#lib/server/auth/sessions';

// Sign out: a form post (SvelteKit checks its origin), so a link can't sign anyone out.
// Every sign-out button posts here. It ends on the public site, which offers Log in again.
export const POST = (event) => {
	const { cookies, url } = event;
	const ended = endSession(cookies.get(SESSION_COOKIE));
	const user = ended && db().users.find((u) => u.id === ended.userId);
	if (user) mutate((d) => audit(d, { actor: user, action: 'auth.signed-out', target: user, ip: clientIp(event) }));
	clearSessionCookie(cookies, url);
	redirect(303, resolve('/(public)'));
};
