import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { canLoadUpload } from '#lib/server/entry-images';
import { fileResponse } from '#lib/server/file-response';
import { findMedia } from '#lib/server/media';
import { readWorldUpload } from '#lib/server/themes';
import { allowedWidth, thumbnail } from '#lib/server/thumbnails';

// Uploaded images, served only to members of the campaign. World-level pages
// are shared by every campaign of the world, so an image uploaded to one of
// them in another campaign is looked up there too (file names are content
// hashes, so they never clash). An image only entries use goes only to
// members who can read one of those entries (see #lib/server/entry-images).
// ?w=<width> asks for a smaller WebP copy (see #lib/server/thumbnails); the
// original is served when no smaller copy is worth making. Video and audio of
// entry text have the same addresses and rules, and are streamed.
export const GET = async ({ params, locals, url, request }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!canLoadUpload(data, viewer, campaign, params.file)) error(404, 'Not found');
	const media = findMedia(data, campaign, params.file);
	if (media) return fileResponse(request, media, { 'content-security-policy': "default-src 'none'", 'cache-control': 'private, max-age=31536000, immutable' });
	const file = readWorldUpload(data, campaign, params.file);
	if (!file) error(404, 'Not found');
	const width = allowedWidth(url.searchParams.get('w'));
	const small = width && file.type !== 'image/x-icon' ? await thumbnail(file.owner, params.file, file.bytes, width) : null;
	return new Response(new Uint8Array(small ?? file.bytes), {
		headers: {
			'content-type': small ? 'image/webp' : file.type,
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'",
			// file names are content hashes, so they never change
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};
