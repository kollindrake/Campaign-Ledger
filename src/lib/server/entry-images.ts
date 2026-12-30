import type { Campaign, Directory, Entry, LedgerData, User } from '#lib/types';
import { canView, canViewDirectory, isMember, may, seesHidden } from './access';
import { generation } from './store';

// Who may load an uploaded image, video or audio file (all called images below).
// Campaign uploads (banners, builder images,
// pictures and images in entry text) share one folder and are served by
// /c/:slug/theme-assets/:file. An image that only entries use is private to
// those entries: a member gets it only from an entry they can read, and from
// inside a GM secret only when they read those. Images on a directory's landing
// page follow the directory the same way. Images the campaign's settings use (theme, banner,
// homepage, login and 404 pages) stay open to every member, as before.

const FILE = /[a-f0-9]{16,64}\.(?:ico|png|jpe?g|webp|gif|mp4|webm|mp3|m4a|weba|ogg|wav|flac)/g;

interface Use {
	entry: Entry;
	/** only used inside a GM secret block */
	secret: boolean;
}
interface LandingUse {
	directory: Directory;
	secret: boolean;
}

let index: { gen: number; data: LedgerData; byFile: Map<string, Use[]>; landings: Map<string, LandingUse[]>; open: Set<string> } | null = null;

type Node = { type?: string; attrs?: { src?: string }; content?: unknown };

function walk(nodes: unknown, secret: boolean, found: (src: string, secret: boolean) => void) {
	if (!Array.isArray(nodes)) return;
	for (const n of nodes as Node[]) {
		if (!n || typeof n !== 'object') continue;
		if ((n.type === 'image' || n.type === 'media') && typeof n.attrs?.src === 'string') found(n.attrs.src, secret);
		else walk(n.content, secret || n.type === 'secret', found);
	}
}

/** The files an entry uses: its picture, its banner and the images, video and audio in its text (secret = only inside GM secrets). */
export function imagesOf(e: Entry): Map<string, boolean> {
	const out = new Map<string, boolean>();
	const add = (src: string, secret: boolean) => out.set(src, (out.get(src) ?? true) && secret);
	if (e.picture) add(e.picture, false);
	if (e.banner?.image) add(e.banner.image, false);
	walk(e.body?.content, false, add);
	return out;
}

function build(data: LedgerData) {
	if (index && index.gen === generation() && index.data === data) return index;
	const byFile = new Map<string, Use[]>();
	for (const e of data.entries) {
		for (const [file, secret] of imagesOf(e)) {
			const list = byFile.get(file);
			if (list) list.push({ entry: e, secret });
			else byFile.set(file, [{ entry: e, secret }]);
		}
	}
	const landings = new Map<string, LandingUse[]>();
	for (const d of data.directories ?? [])
		walk(d.landing?.content, false, (src, secret) => {
			const use = { directory: d, secret };
			const list = landings.get(src);
			if (list) list.push(use);
			else landings.set(src, [use]);
		});
	// Files named anywhere in campaign or world settings and themes are open to members.
	const open = new Set<string>();
	for (const part of [data.campaigns, data.worlds, data.themes]) {
		for (const m of JSON.stringify(part ?? []).matchAll(FILE)) open.add(m[0]);
	}
	index = { gen: generation(), data, byFile, landings, open };
	return index;
}

const canReadUse = (viewer: User, campaign: Campaign, uses: Use[]) => uses.some((u) => canView(viewer, campaign, u.entry) && (!u.secret || seesHidden(viewer, campaign, u.entry)));

const canReadLanding = (viewer: User, campaign: Campaign, uses: LandingUse[]) =>
	uses.some((u) => canViewDirectory(viewer, campaign, u.directory.id) && (!u.secret || may(viewer, campaign, 'view_hidden', u.directory.id)));

/**
 * Whether this member may load an uploaded campaign image: settings images and
 * images of entries and directory landing pages they can read.
 */
export function canLoadUpload(data: LedgerData, viewer: User, campaign: Campaign, file: string): boolean {
	if (!isMember(campaign, viewer)) return false;
	const { byFile, landings, open } = build(data);
	const uses = byFile.get(file);
	const landing = landings.get(file);
	if (open.has(file)) return true;
	if (landing && canReadLanding(viewer, campaign, landing)) return true;
	// Nothing uses it (yet): just uploaded in an editor, or left over. File names
	// are content hashes, so only whoever uploaded or was sent one knows it.
	if (!uses) return !landing;
	return canReadUse(viewer, campaign, uses) || (may(viewer, campaign, 'view_hidden') && uses.every((u) => !!u.entry.deletedAt));
}

/** Whether every member may load this image already, so showing it to the whole campaign gives nothing away. */
export function everyoneCanLoad(data: LedgerData, campaign: Campaign, file: string): boolean {
	return data.users.filter((u) => isMember(campaign, u)).every((u) => canLoadUpload(data, u, campaign, file));
}
