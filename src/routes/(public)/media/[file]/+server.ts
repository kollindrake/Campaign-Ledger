import { error } from '@sveltejs/kit';
import { primaryCampaign } from '#lib/server/instance';
import { isPublicFile } from '#lib/server/public-site';
import { db } from '#lib/server/store';
import { readWorldUpload } from '#lib/server/themes';
import { allowedWidth, thumbnail } from '#lib/server/thumbnails';

// Images of the public site, for anyone: only the files its pages can show
// (see isPublicFile). Every other upload answers 404, the same as a file that
// doesn't exist. Cached briefly, so an image goes away soon after its entry is
// taken off the public site.
export const GET = async ({ params, url }) => {
	const data = db();
	const campaign = primaryCampaign(data);
	if (!campaign || !isPublicFile(data, campaign, params.file)) error(404, 'Not found');
	const file = readWorldUpload(data, campaign, params.file);
	if (!file) error(404, 'Not found');
	const width = allowedWidth(url.searchParams.get('w'));
	const small = width && file.type !== 'image/x-icon' ? await thumbnail(file.owner, params.file, file.bytes, width) : null;
	return new Response(new Uint8Array(small ?? file.bytes), {
		headers: {
			'content-type': small ? 'image/webp' : file.type,
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'",
			'cache-control': 'private, max-age=300'
		}
	});
};
