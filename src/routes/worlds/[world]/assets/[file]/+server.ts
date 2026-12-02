import { error } from '@sveltejs/kit';
import { readBannerUpload } from '#lib/server/themes';
import { campaignsOfWorld, worldContext } from '#lib/server/worlds';

// Images in world pages. Uploads are still stored per campaign (a world media
// library comes later), so a world page looks in each of the world's
// campaigns. File names are content hashes. Members of the world only.
export const GET = ({ params, locals }) => {
	const { data, world } = worldContext(params.world, locals.viewer);
	for (const c of campaignsOfWorld(data, world.id)) {
		const file = readBannerUpload(c.id, params.file);
		if (file)
			return new Response(new Uint8Array(file.bytes), {
				headers: {
					'content-type': file.type,
					'x-content-type-options': 'nosniff',
					'content-security-policy': "default-src 'none'",
					'cache-control': 'private, max-age=31536000, immutable'
				}
			});
	}
	error(404, 'Not found');
};
