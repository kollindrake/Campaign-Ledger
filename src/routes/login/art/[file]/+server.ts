import { error } from '@sveltejs/kit';
import { db } from '#lib/server/store';
import { primaryCampaign } from '#lib/server/instance';
import { readLoginAsset } from '#lib/server/login-page';

// Artwork for the sign-in page, open to signed-out visitors. Only the images
// the saved login look shows (its background and the campaign logo) are
// served; every other upload stays behind /c/:slug/theme-assets.
export const GET = ({ params }) => {
	const data = db();
	const file = readLoginAsset(data, primaryCampaign(data), params.file);
	if (!file) error(404, 'Not found');
	return new Response(new Uint8Array(file.bytes), {
		headers: {
			'content-type': file.type,
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'",
			// content-hash names never change, but the GM may stop showing one
			'cache-control': 'public, max-age=3600'
		}
	});
};
