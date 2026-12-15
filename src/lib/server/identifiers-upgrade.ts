import { readIdentifier, suggestIdentifier, uniqueIdentifier, wasGeneratedFrom } from '#lib/identifier';
import { slugify } from '#lib/slug';
import type { SlugRedirect } from '#lib/types';

type RawEntry = { id: string; worldId: string; name: string; slug: string };
type Raw = Record<string, unknown> & {
	version: number;
	entries?: RawEntry[];
	slugRedirects?: SlugRedirect[];
};

/**
 * v17 -> v18: every entry gets an identifier in the new form. One that was
 * generated from the entry's name is generated again by the new rules
 * ("the-red-olive-grove" -> "red_olive_grove"); one a person chose keeps its
 * words with underscores. The old address is remembered, so every saved link
 * and bookmark keeps working. Links in stored text point at ids and are
 * untouched. A new demo ledger passes redirects: false (it has no old addresses).
 */
export function identifiersUpgrade<T extends Raw>(d: T, at = new Date().toISOString(), opts: { redirects?: boolean } = {}): T & { version: number } {
	const entries = (d.entries ?? []).map((e) => ({ ...e }));
	const redirects = [...(d.slugRedirects ?? [])];
	const taken = new Map<string, Set<string>>();
	const takenIn = (w: string) => taken.get(w) ?? taken.set(w, new Set()).get(w)!;
	// identifiers already in the new form keep theirs and are placed first
	const ok = (s: string) => /^[a-z0-9][a-z0-9_]*$/.test(s);
	for (const e of entries) if (ok(e.slug)) takenIn(e.worldId).add(e.slug);
	for (const e of entries) {
		if (ok(e.slug)) continue;
		const old = e.slug;
		const chosen = old && !wasGeneratedFrom(old, slugify(e.name || e.id)) ? readIdentifier(old) : null;
		const base = typeof chosen === 'string' ? chosen : suggestIdentifier(e.name || e.id);
		const next = uniqueIdentifier(base, (x) => takenIn(e.worldId).has(x));
		takenIn(e.worldId).add(next);
		e.slug = next;
		if (opts.redirects !== false && old && !redirects.some((r) => r.worldId === e.worldId && r.type === 'page' && r.slug === old))
			redirects.push({
				worldId: e.worldId,
				type: 'page',
				slug: old,
				targetId: e.id,
				createdAt: at
			});
	}
	// a redirect never shadows a live identifier
	const live = new Set(entries.map((e) => `${e.worldId}\u0000${e.slug}`));
	return {
		...d,
		version: 18,
		entries,
		slugRedirects: redirects.filter((r) => r.type !== 'page' || !live.has(`${r.worldId}\u0000${r.slug}`))
	} as T & { version: number };
}
