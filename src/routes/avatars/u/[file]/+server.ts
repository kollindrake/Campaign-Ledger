import { error } from '@sveltejs/kit';
import { robotSeed } from '#lib/server/avatars';
import { robotSvg } from '#lib/server/robot-avatar';
import { db } from '#lib/server/store';

// An account's robot avatar as SVG, drawn from the seed on its avatar.
// Signed-in viewers only (hooks.server.ts). Links carry ?v=<fingerprint of
// the seed and style>, so the picture can be cached for good: a new seed gives
// it a new URL. An id with no account (a deleted one, in the audit log) gets a
// robot seeded by that id.
export const GET = ({ params, url }) => {
	const m = /^([A-Za-z0-9_-]{1,64})\.svg$/.exec(params.file);
	if (!m) error(404, 'Not found');
	const user = db().users.find((u) => u.id === m[1]);
	const svg = robotSvg(user ? robotSeed(user) : m[1]);
	return new Response(svg, {
		headers: {
			'content-type': 'image/svg+xml; charset=utf-8',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
			'cache-control': url.searchParams.has('v') ? 'private, max-age=31536000, immutable' : 'private, no-cache'
		}
	});
};
