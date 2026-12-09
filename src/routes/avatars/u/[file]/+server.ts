import { error } from '@sveltejs/kit';
import { planetSeed } from '#lib/server/avatars';
import { planetSvg } from '#lib/server/planet-avatar';
import { db } from '#lib/server/store';

// An account's planet avatar as SVG, seeded by its username. Signed-in
// viewers only (hooks.server.ts). Links carry ?v=<fingerprint of the seed and
// style>, so the picture can be cached for good: a change gives it a new URL.
// An id with no account (a deleted one, in the audit log) gets a planet seeded
// by that id.
export const GET = ({ params, url }) => {
	const m = /^([A-Za-z0-9_-]{1,64})\.svg$/.exec(params.file);
	if (!m) error(404, 'Not found');
	const user = db().users.find((u) => u.id === m[1]);
	const svg = planetSvg(user ? planetSeed(user) : m[1]);
	return new Response(svg, {
		headers: {
			'content-type': 'image/svg+xml; charset=utf-8',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
			'cache-control': url.searchParams.has('v') ? 'private, max-age=31536000, immutable' : 'private, no-cache'
		}
	});
};
