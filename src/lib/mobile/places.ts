// Where each tab was left. Moving from an entry to the rulebook and back
// should land on the same entry, at the same line, so a tab leads to the last
// page read in it; pressing the tab you are already in goes to its first page.
// Kept in memory only: nothing about what someone read outlives the page.

export type TabId = 'home' | 'world' | 'rules' | 'maps' | 'search' | 'more';

/** The tab a page belongs to. */
export function tabOf(pathname: string, base: string): TabId {
	const rest = pathname.slice(base.length);
	if (rest === '' || rest === '/') return 'home';
	if (/^\/(w|e|k|new)(\/|$)/.test(rest)) return 'world';
	if (/^\/rules(\/|$)/.test(rest)) return 'rules';
	if (/^\/maps(\/|$)/.test(rest)) return 'maps';
	if (/^\/search(\/|$)/.test(rest)) return 'search';
	return 'more';
}

/** Pages worth coming back to: reading pages, not forms. */
export function isPlace(pathname: string, base: string): boolean {
	const rest = pathname.slice(base.length);
	return /^\/(w|k|rules|maps)(\/[^/]+)?$/.test(rest) || /^\/e\/[^/]+$/.test(rest) || rest === '/search';
}

/** The page above this one, for Back when there is no earlier page to return to. */
export function parentOf(pathname: string, base: string, trail: { slug: string }[] = []): string {
	const parts = pathname.slice(base.length).split('/').filter(Boolean);
	if (parts.length <= 1) return base;
	if (parts[0] === 'e') return parts.length > 2 ? `${base}/e/${parts[1]}` : trail.length ? `${base}/w/${trail[trail.length - 1].slug}` : `${base}/w`;
	if (parts[0] === 'k') return `${base}/w`;
	if (parts[0] === 'configuration') return base;
	return `${base}/${parts.slice(0, -1).join('/')}`;
}

export interface Place {
	href: string;
	scroll: number;
}

export class Places {
	#at = new Map<TabId, Place>();
	remember(url: { pathname: string; search: string }, base: string, scroll: number) {
		if (!isPlace(url.pathname, base)) return;
		const q = new URLSearchParams(url.search);
		// one-time notices and the editor are not places
		for (const k of ['saved', 'created', 'restored', 'mode']) q.delete(k);
		const search = q.toString();
		this.#at.set(tabOf(url.pathname, base), { href: url.pathname + (search ? `?${search}` : ''), scroll });
	}
	/** The page can't be opened any more (deleted, or no longer shared). */
	forget(url: { pathname: string }, base: string) {
		this.#at.delete(tabOf(url.pathname, base));
	}
	get(tab: TabId): Place | null {
		return this.#at.get(tab) ?? null;
	}
}
