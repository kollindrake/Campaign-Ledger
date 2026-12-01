import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { readBannerUpload } from '#lib/server/themes';

// Uploaded banner images, served only to members of the campaign.
export const GET = ({ params, locals }) => {
	const { campaign } = campaignContext(params.campaign, locals.viewer);
	const file = readBannerUpload(campaign.id, params.file);
	if (!file) error(404, 'Not found');
	return new Response(new Uint8Array(file.bytes), {
		headers: {
			'content-type': file.type,
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'",
			// file names are content hashes, so they never change
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};
