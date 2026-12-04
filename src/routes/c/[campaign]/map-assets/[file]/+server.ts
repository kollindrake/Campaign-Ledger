import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { canViewAsset } from '#lib/server/maps/access';
import { readMapAsset } from '#lib/server/maps/assets';

// Map and marker images. Served only when a map or marker the viewer can see
// uses the file, so a GM-only map's image never reaches a player even if they
// learn its name. Missing, hidden and unknown files all look the same.
export const GET = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!canViewAsset(data, viewer, campaign, params.file)) error(404, 'Not found');
	const file = readMapAsset(campaign.worldId, params.file);
	if (!file) error(404, 'Not found');
	return new Response(new Uint8Array(file.bytes), {
		headers: {
			'content-type': file.type,
			'content-length': String(file.bytes.length),
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'",
			// names are content hashes, so a file never changes; private because access depends on the viewer
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};
