import fs from 'node:fs';
import path from 'node:path';
import type { Campaign, LedgerData, MediaKind } from '#lib/types';
import { MEDIA_TYPES, mediaKind } from '#lib/media';
import { receiveInto, type Chunk, type ChunkResult } from './chunked-upload';
import { maxUploadBytes } from './env';
import { uploadsDir } from './store';

// Video and audio in entry text. Files live in the upload store under
// uploads/media/<campaign id>/, named by a hash of their bytes, and arrive in
// pieces at /c/:campaign/media (see ./chunked-upload). They are served from
// the same addresses as images (/c/:campaign/theme-assets/:file, and
// /media/:file on the public site), by the same rules (see ./entry-images).

/** Largest video or audio file: 250 MB, or MAX_UPLOAD_SIZE_MB when that is lower. */
export const MAX_MEDIA = 250 * 1024 * 1024;
export const maxMediaBytes = () => Math.min(MAX_MEDIA, maxUploadBytes() ?? MAX_MEDIA);

const mediaDir = (campaignId: string) => path.join(uploadsDir(), 'media', campaignId.replace(/[^a-z0-9_-]/gi, ''));

const latin = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString('latin1');

/**
 * The extension for a file, from its first bytes; null when it isn't a format
 * browsers play. MP4 and WebM hold video or only sound, and their first bytes
 * don't say which, so `wants` (what the author's browser found) decides.
 */
export function mediaExtension(head: Buffer, wants: MediaKind): string | null {
	if (latin(head, 4, 8) === 'ftyp') {
		const brand = latin(head, 8, 12);
		// HEIC and AVIF pictures use the same container
		if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif|avis)$/.test(brand)) return null;
		return wants === 'audio' || /^M4[AB] $/.test(brand) ? 'm4a' : 'mp4';
	}
	if (head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return latin(head, 0, 64).includes('webm') ? (wants === 'audio' ? 'weba' : 'webm') : null;
	if (latin(head, 0, 4) === 'OggS') return latin(head, 0, 512).includes('theora') ? null : 'ogg';
	if (latin(head, 0, 4) === 'RIFF' && latin(head, 8, 12) === 'WAVE') return 'wav';
	if (latin(head, 0, 4) === 'fLaC') return 'flac';
	if (latin(head, 0, 3) === 'ID3') return 'mp3';
	// an MPEG audio frame, layer III
	if (head.length > 2 && head[0] === 0xff && (head[1] & 0xe6) === 0xe2) return 'mp3';
	return null;
}

export function receiveMedia(campaignId: string, wants: MediaKind, chunk: Chunk): Promise<ChunkResult> {
	const max = maxMediaBytes();
	return receiveInto(
		{
			dir: mediaDir(campaignId),
			max,
			empty: 'That file is empty.',
			tooLarge: `Video and audio files can be up to ${Math.round(max / 1024 / 1024)} MB.`,
			kind: (head) => {
				const ext = mediaExtension(head, wants);
				return ext ? { ext } : { error: 'Use an MP4, WebM or MOV video, or MP3, M4A, OGG, WAV or FLAC audio.' };
			}
		},
		chunk
	);
}

/** Where an uploaded file of the campaign, or of another campaign of its world, is stored (as readWorldUpload does for images). */
export function findMedia(data: LedgerData, campaign: Campaign, file: string): { path: string; type: string; size: number } | null {
	if (!mediaKind(file)) return null;
	for (const c of [campaign, ...data.campaigns.filter((x) => x.worldId === campaign.worldId && x.id !== campaign.id)]) {
		const p = path.join(mediaDir(c.id), file);
		try {
			const st = fs.statSync(p);
			if (st.isFile()) return { path: p, type: MEDIA_TYPES[file.slice(file.lastIndexOf('.') + 1)], size: st.size };
		} catch {
			/* not in this campaign */
		}
	}
	return null;
}
