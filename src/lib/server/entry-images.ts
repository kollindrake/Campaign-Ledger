import type { Campaign, Entry, LedgerData, User } from '#lib/types';
import { canView, roleIn } from './access';
import { generation } from './store';

// Who may load an uploaded image. Campaign uploads (banners, builder images,
// pictures and images in entry text) share one folder and are served by
// /c/:slug/theme-assets/:file. An image that only entries use is private to
// those entries: a player gets it only from an entry they can read, and not
// from inside a GM secret. Images the campaign's settings use (theme, banner,
// homepage, login and 404 pages) stay open to every member, as before.

const FILE = /[a-f0-9]{16,64}\.(?:ico|png|jpe?g|webp|gif)/g;

interface Use {
	entry: Entry;
	/** only used inside a GM secret block */
	secret: boolean;
}

let index: { gen: number; data: LedgerData; byFile: Map<string, Use[]>; open: Set<string> } | null = null;

type Node = { type?: string; attrs?: { src?: string }; content?: unknown };

function walk(nodes: unknown, secret: boolean, found: (src: string, secret: boolean) => void) {
	if (!Array.isArray(nodes)) return;
	for (const n of nodes as Node[]) {
		if (!n || typeof n !== 'object') continue;
		if (n.type === 'image' && typeof n.attrs?.src === 'string') found(n.attrs.src, secret);
		else walk(n.content, secret || n.type === 'secret', found);
	}
}

/** The image files an entry uses: its picture and the images in its text (secret = only inside GM secrets). */
export function imagesOf(e: Entry): Map<string, boolean> {
	const out = new Map<string, boolean>();
	const add = (src: string, secret: boolean) => out.set(src, (out.get(src) ?? true) && secret);
	if (e.picture) add(e.picture, false);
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
	// Files named anywhere in campaign or world settings and themes are open to members.
	const open = new Set<string>();
	for (const part of [data.campaigns, data.worlds, data.themes]) {
		for (const m of JSON.stringify(part ?? []).matchAll(FILE)) open.add(m[0]);
	}
	index = { gen: generation(), data, byFile, open };
	return index;
}

/**
 * Whether this member may load an uploaded campaign image. GMs load anything;
 * players load settings images and images of entries they can read.
 */
export function canLoadUpload(data: LedgerData, viewer: User, campaign: Campaign, file: string): boolean {
	const role = roleIn(campaign, viewer);
	if (!role) return false;
	if (role === 'gm') return true;
	const { byFile, open } = build(data);
	const uses = byFile.get(file);
	if (!uses || open.has(file)) return true;
	return uses.some((u) => !u.secret && canView(viewer, campaign, u.entry));
}
