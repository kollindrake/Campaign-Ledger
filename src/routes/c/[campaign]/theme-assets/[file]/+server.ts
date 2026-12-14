import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { canLoadUpload } from '#lib/server/entry-images';
import { readBannerUpload } from '#lib/server/themes';

// Uploaded images, served only to members of the campaign. World-level pages
// are shared by every campaign of the world, so an image uploaded to one of
// them in another campaign is looked up there too (file names are content
// hashes, so they never clash). An image only entries use goes only to
// members who can read one of those entries (see #lib/server/entry-images).
export const GET = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!canLoadUpload(data, viewer, campaign, params.file)) error(404, 'Not found');
	const file =
		readBannerUpload(campaign.id, params.file) ??
		data.campaigns
			.filter((c) => c.worldId === campaign.worldId && c.id !== campaign.id)
			.map((c) => readBannerUpload(c.id, params.file))
			.find((f) => f !== null) ??
		null;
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
