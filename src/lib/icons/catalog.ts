// Search over every Lucide icon for the directory icon picker. The catalog
// (names and keywords from lucide.dev) is a separate chunk, loaded with the
// picker. Regenerate it with scripts/icon-catalog.mjs after upgrading lucide.

export interface IconEntry {
	name: string;
	/** keywords from lucide.dev, space separated */
	tags: string;
}

let catalog: Promise<IconEntry[]> | null = null;

export function loadCatalog(): Promise<IconEntry[]> {
	catalog ??= import('./catalog.json').then((m) =>
		Object.entries(m.default as Record<string, string>).map(([name, tags]) => ({ name, tags }))
	);
	return catalog;
}

/** Icons matching a query: name matches first, then keyword matches. An empty query keeps the catalog order. */
export function searchIcons(all: IconEntry[], query: string): IconEntry[] {
	const words = query.toLowerCase().trim().split(/[\s,]+/).filter(Boolean);
	if (!words.length) return all;
	const scored: { e: IconEntry; s: number }[] = [];
	for (const e of all) {
		let s = 0;
		for (const w of words) {
			if (e.name === w) s += 100;
			else if (e.name.startsWith(w)) s += 30;
			else if (e.name.includes(w)) s += 15;
			else if (` ${e.tags} `.includes(` ${w} `)) s += 10;
			else if (e.tags.includes(w)) s += 4;
			else {
				s = 0;
				break;
			}
		}
		if (s) scored.push({ e, s });
	}
	return scored.sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name)).map((x) => x.e);
}

/** 'folder-open' -> 'Folder open' */
export const iconLabel = (name: string) => {
	const t = name.replace(/-/g, ' ');
	return t.charAt(0).toUpperCase() + t.slice(1);
};
