// Entry unique identifiers: the readable, stable key of an entry, used in its
// URL (/c/:campaign/e/red_olive_grove) and to write a link that names one
// entry exactly when two share a display name. The identifier is stored as
// Entry.slug and is unique within the world. The database id stays the
// entry's identity: links in stored text, relations, properties and
// permissions point at the id, so an identifier may change (the old one keeps
// working as a redirect) without breaking anything.
//
// Rules: lowercase letters, digits and underscores, starting with a letter or
// digit, at most 80 characters. A suggested identifier leaves out a leading
// "The", "A" or "An".

export const IDENTIFIER_RE = /^[a-z0-9][a-z0-9_]*$/;
export const IDENTIFIER_MAX = 80;

const ARTICLE = /^(the|a|an)\s+/i;

function clean(text: string): string {
	return text
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/['’`]/g, '')
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.slice(0, IDENTIFIER_MAX)
		.replace(/_+$/g, '');
}

/** "The Red Olive Grove" -> "red_olive_grove". Never empty. */
export function suggestIdentifier(name: string, fallback = 'entry'): string {
	const trimmed = name.trim();
	const bare = trimmed.replace(ARTICLE, '');
	return clean(bare) || clean(trimmed) || fallback;
}

/** The identifier itself, or the first free "x_2", "x_3", … */
export function uniqueIdentifier(base: string, taken: (id: string) => boolean): string {
	const root = IDENTIFIER_RE.test(base) && base.length <= IDENTIFIER_MAX ? base : suggestIdentifier(base);
	if (!taken(root)) return root;
	for (let n = 2; ; n++) {
		const suffix = `_${n}`;
		const s = root.slice(0, IDENTIFIER_MAX - suffix.length).replace(/_+$/g, '') + suffix;
		if (!taken(s)) return s;
	}
}

/**
 * What a person typed as an identifier, tidied: lowercase, spaces and dashes
 * become underscores, other punctuation goes. Returns an error for an
 * identifier that is still empty or too long.
 */
export function readIdentifier(raw: string): string | { error: string } {
	const s = raw
		.trim()
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/['’`]/g, '')
		.replace(/[\s-]+/g, '_')
		.replace(/[^a-z0-9_]/g, '')
		.replace(/_{2,}/g, '_')
		.replace(/^_+|_+$/g, '');
	if (!s)
		return {
			error: 'Give the entry a unique identifier: lowercase letters, numbers and underscores.'
		};
	if (s.length > IDENTIFIER_MAX)
		return {
			error: `Keep the unique identifier under ${IDENTIFIER_MAX} characters.`
		};
	return s;
}

export const duplicateIdentifierMessage = (id: string) => `An entry with the unique identifier '${id}' already exists. Please choose a different identifier.`;

/** Was this identifier generated from this name (before the new rules: with dashes, maybe numbered)? */
export function wasGeneratedFrom(slug: string, legacySlug: string): boolean {
	return slug === legacySlug || new RegExp(`^${legacySlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d+$`).test(slug);
}
