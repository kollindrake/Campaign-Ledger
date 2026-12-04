import { error } from '@sveltejs/kit';
import { readAvatarImage } from '#lib/server/avatars';

// Uploaded profile images. Signed-in viewers only (hooks.server.ts). File
// names are content hashes, so they never change.
export const GET = ({ params }) => {
	const file = readAvatarImage(params.file);
	if (!file) error(404, 'Not found');
	return new Response(new Uint8Array(file.bytes), {
		headers: {
			'content-type': file.type,
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'",
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};
