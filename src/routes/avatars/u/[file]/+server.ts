import { error } from '@sveltejs/kit';
import { avatarSvg } from '#lib/avatar/generate';
import { avatarPrefsOf } from '#lib/server/avatars';
import { db } from '#lib/server/store';

// An account's generated avatar as SVG. Signed-in viewers only (hooks.server.ts).
// Links carry ?v=<fingerprint of the preferences>, so the picture can be
// cached for good: a change gives it a new URL. An id with no account (a
// deleted one, in the audit log) still gets its original generated picture.
export const GET = ({ params, url }) => {
	const m = /^([A-Za-z0-9_-]{1,64})\.svg$/.exec(params.file);
	if (!m) error(404, 'Not found');
	const user = db().users.find((u) => u.id === m[1]);
	const name = user ? user.name?.trim() || user.handle : url.searchParams.get('name')?.slice(0, 80) || '?';
	const svg = avatarSvg({ seed: m[1], name, prefs: user ? avatarPrefsOf(user) : avatarPrefsOf({ id: m[1], avatar: null }) });
	return new Response(svg, {
		headers: {
			'content-type': 'image/svg+xml; charset=utf-8',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
			'cache-control': url.searchParams.has('v') ? 'private, max-age=31536000, immutable' : 'private, no-cache'
		}
	});
};
