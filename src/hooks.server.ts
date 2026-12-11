import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { SESSION_COOKIE, verifySessionToken } from '#lib/server/auth';
import { db } from '#lib/server/store';

const PUBLIC_PREFIXES = ['/login', '/signup', '/logout', '/invite/'];

function isPublicPath(pathname: string): boolean {
	return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export const handle: Handle = async ({ event, resolve }) => {
	const data = db();
	const uid = verifySessionToken(event.cookies.get(SESSION_COOKIE));
	const user = uid ? (data.users.find((u) => u.id === uid) ?? null) : null;
	event.locals.viewer = user;

	if (!user && !isPublicPath(event.url.pathname)) {
		if (event.url.pathname.endsWith('.json')) {
			return new Response(JSON.stringify({ error: 'Unauthorized' }), {
				status: 401,
				headers: { 'content-type': 'application/json' }
			});
		}
		const next = `${event.url.pathname}${event.url.search}`;
		const target = next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login';
		redirect(303, target);
	}

	return resolve(event);
};
