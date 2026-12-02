// Readable URL slugs. A slug is only an address: every record keeps its id,
// and links, relations and permissions point at the id, so a slug may change
// (the old one is kept as a redirect) without breaking anything.

export const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
export const SLUG_MAX = 80;

/** "Ștefan Radu's Café" -> "stefan-radus-cafe". Never empty. */
export function slugify(text: string, fallback = 'page'): string {
	const s = text
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/['’]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, SLUG_MAX)
		.replace(/-+$/g, '');
	return s || fallback;
}

/** The slug itself, or the first free "slug-2", "slug-3", … */
export function uniqueSlug(base: string, taken: (slug: string) => boolean): string {
	const root = slugify(base);
	if (!taken(root)) return root;
	for (let n = 2; ; n++) {
		const suffix = `-${n}`;
		const s = root.slice(0, SLUG_MAX - suffix.length).replace(/-+$/g, '') + suffix;
		if (!taken(s)) return s;
	}
}
