// The campaign's site icon (favicon): turning uploads into ICO files, and
// serving the published one to every page of the deployment.
//
// Upload flow (Campaign Settings → Appearance → Theme → Site icon):
//   1. prepareSiteIcon: an ICO is checked and stored as is; any other image is
//      decoded, turned upright, reduced to its first frame and sent back as a
//      plain PNG for the adjustment dialog (browsers cannot show HEIC or TIFF).
//   2. applySiteIcon: that PNG plus the dialog's fit/zoom/offset/background
//      becomes a 7-size ICO, stored like any theme asset under a content-hash
//      name. The name changes whenever the icon does, which is the cache busting.
// The icon goes live when the theme is published (theme.banner.favicon).

import { MAX_SOURCE_BYTES, RECOMMENDED_SIDE, normalizeIconLayout } from '#lib/site-icon';
import type { LedgerData } from '#lib/types';
import { DEFAULT_LIMITS, FORMAT_LABEL, ImageError, detectFormat, imageToIco, normalizeToPng, validateIco } from './images/convert';
import { primaryCampaign } from './instance';
import { publishedTheme, readBannerUpload, saveFaviconUpload } from './themes';

const LIMITS = { ...DEFAULT_LIMITS, maxBytes: MAX_SOURCE_BYTES };

export type PreparedIcon =
	| { kind: 'ico'; file: string }
	| {
			kind: 'image';
			/** upright first frame as a PNG data URL, at most 1024 px on its longest side */
			preview: string;
			width: number;
			height: number;
			sourceWidth: number;
			sourceHeight: number;
			format: string;
			animated: boolean;
			/** smaller than the recommended 256 × 256 */
			small: boolean;
	  };

const message = (e: unknown) => (e instanceof ImageError ? e.message : 'The image could not be converted. Try another file.');

export async function prepareSiteIcon(campaignId: string, bytes: Buffer): Promise<PreparedIcon | { error: string }> {
	if (!bytes.length) return { error: 'Choose an image file.' };
	if (bytes.length > MAX_SOURCE_BYTES) return { error: 'Images can be up to 10 MB.' };
	try {
		if (detectFormat(bytes) === 'ico') {
			validateIco(bytes);
			const saved = saveFaviconUpload(campaignId, bytes);
			return 'error' in saved ? saved : { kind: 'ico', file: saved.file };
		}
		const out = await normalizeToPng(bytes, { maxSide: 1024, limits: LIMITS });
		return {
			kind: 'image',
			preview: `data:image/png;base64,${out.png.toString('base64')}`,
			width: out.width,
			height: out.height,
			sourceWidth: out.sourceWidth,
			sourceHeight: out.sourceHeight,
			format: FORMAT_LABEL[out.format],
			animated: out.animated,
			small: out.format !== 'svg' && Math.min(out.sourceWidth, out.sourceHeight) < RECOMMENDED_SIDE
		};
	} catch (e) {
		return { error: message(e) };
	}
}

export async function applySiteIcon(campaignId: string, bytes: Buffer, layout: unknown): Promise<{ file: string } | { error: string }> {
	if (!bytes.length) return { error: 'Choose an image file.' };
	if (detectFormat(bytes) === 'ico') return { error: 'ICO files are used as they are; upload it again instead.' };
	try {
		const { ico } = await imageToIco(bytes, normalizeIconLayout(layout), { limits: LIMITS });
		return saveFaviconUpload(campaignId, ico);
	} catch (e) {
		return { error: message(e) };
	}
}

// ---------- serving ----------

/** The published icon of the campaign this deployment serves, or null for the Ledger default. */
export function publishedSiteIcon(data: LedgerData): string | null {
	const c = primaryCampaign(data);
	return c ? publishedTheme(data, c.id).banner.favicon : null;
}

/** The published icon's bytes, only when `file` is that icon (other uploads stay members-only). */
export function readSiteIcon(data: LedgerData, file: string) {
	const c = primaryCampaign(data);
	if (!c || publishedTheme(data, c.id).banner.favicon !== file) return null;
	return readBannerUpload(c.id, file);
}
