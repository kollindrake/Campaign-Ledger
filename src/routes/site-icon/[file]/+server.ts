import { error } from '@sveltejs/kit';
import { db } from '#lib/server/store';
import { readSiteIcon } from '#lib/server/site-icon';

// The published site icon, open to everyone (sign-in, error and 404 pages
// show it too). Only the icon the published theme names is served; every
// other upload stays behind /c/:slug/theme-assets. Names are content hashes,
// so a new icon gets a new address and browsers fetch it straight away.
export const GET = ({ params }) => {
	const file = readSiteIcon(db(), params.file);
	if (!file) error(404, 'Not found');
	return new Response(new Uint8Array(file.bytes), {
		headers: {
			'content-type': file.type,
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'",
			'cache-control': 'public, max-age=31536000, immutable'
		}
	});
};
