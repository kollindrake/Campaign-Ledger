import type { MediaKind } from './types';

// Video and audio files in entry text. A file name says which it is: the
// server names uploads by what is inside them (see #lib/server/media), never
// by what they were called.

export const MEDIA_TYPES: Record<string, string> = {
	mp4: 'video/mp4',
	webm: 'video/webm',
	mp3: 'audio/mpeg',
	m4a: 'audio/mp4',
	weba: 'audio/webm',
	ogg: 'audio/ogg',
	wav: 'audio/wav',
	flac: 'audio/flac'
};

const MEDIA_NAME = /^[a-f0-9]{16,64}\.(mp4|webm|mp3|m4a|weba|ogg|wav|flac)$/;

/** Is this the name of an uploaded video or audio file, and which? */
export function mediaKind(file: string): MediaKind | null {
	const ext = MEDIA_NAME.exec(file)?.[1];
	return ext ? (MEDIA_TYPES[ext].startsWith('video/') ? 'video' : 'audio') : null;
}

const PICK_VIDEO = ['mp4', 'm4v', 'mov', 'webm'];
const PICK_AUDIO = ['mp3', 'm4a', 'ogg', 'oga', 'opus', 'wav', 'flac', 'weba'];

/** For file inputs. */
export const MEDIA_ACCEPT: Record<MediaKind, string> = {
	video: ['video/mp4', 'video/webm', 'video/quicktime', ...PICK_VIDEO.map((e) => `.${e}`)].join(','),
	audio: ['audio/*', ...PICK_AUDIO.map((e) => `.${e}`)].join(',')
};
export const MEDIA_FORMATS: Record<MediaKind, string> = { video: 'MP4, WebM or MOV', audio: 'MP3, M4A, OGG, WAV or FLAC' };

/** What a file the author picked or dropped looks like, by its type and name; null for anything else. */
export function pickedKind(file: { name: string; type: string }): MediaKind | null {
	if (file.type.startsWith('video/')) return 'video';
	if (file.type.startsWith('audio/')) return 'audio';
	const ext = /\.(\w+)$/.exec(file.name)?.[1].toLowerCase() ?? '';
	return PICK_VIDEO.includes(ext) ? 'video' : PICK_AUDIO.includes(ext) ? 'audio' : null;
}
