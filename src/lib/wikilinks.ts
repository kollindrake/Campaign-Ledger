import { IDENTIFIER_RE, suggestIdentifier } from './identifier';
import { slugify as slugOf } from './slug';

// Entry links in text. Authors write an entry's display name in double
// parentheses: `((The Red Olive Grove))`, `((Red Olive Grove|the grove))` to
// show other words, and `!((The Red Olive Grove))` to embed its card. When
// two entries share a name, the unique identifier names one exactly:
// `((red_olive_grove|The Red Olive Grove))`. The older `[[…]]` form is still
// read everywhere (old text, imports), so nothing written before stops working.
//
// Stored documents keep ids only, so links survive renames and identifier
// changes: before parsing, each name is replaced by `[[id]]`, the internal
// form the rich-text parser reads. Editors get the reverse: ids become names
// again (toNameLinks). A link that names no entry the author can see is kept
// as plain text, parentheses and all, so nothing typed is lost.

export interface LinkTarget {
	id: string;
	name: string;
	/** the entry's unique identifier (Entry.slug) */
	slug?: string;
	/** where it is filed, "Places / Harbours", to tell same-named entries apart */
	path?: string;
}

// [[target|label]] or ((target|label)), with ! in front for an embed
const LINK = /(!?)(?:\[\[([^[\]|\n]{1,200})(?:\|([^[\]\n]{1,200}))?\]\]|\(\(((?:(?!\(\()[^|\n]){1,200}?)(?:\|((?:(?!\(\()[^\n]){1,200}?))?\)\)(?!\)))/g;
const ID = /^[a-z0-9-]{1,80}$/;

const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase();

export type LinkHit = { target: LinkTarget; byTitle: boolean } | { ambiguous: LinkTarget[] } | null;

export function titleIndex(targets: LinkTarget[]) {
	const byId = new Map(targets.map((t) => [t.id, t]));
	const byName = new Map<string, LinkTarget[]>();
	const bySlug = new Map<string, LinkTarget>();
	const byLegacySlug = new Map<string, LinkTarget>();
	for (const t of targets) {
		const k = norm(t.name);
		const list = byName.get(k);
		if (list) list.push(t);
		else byName.set(k, [t]);
		if (t.slug && !bySlug.has(t.slug)) bySlug.set(t.slug, t);
		if (t.slug && !byLegacySlug.has(t.slug.replace(/_/g, '-'))) byLegacySlug.set(t.slug.replace(/_/g, '-'), t);
	}
	const find = (raw: string): LinkHit => {
		const x = raw.trim();
		const id = byId.get(x);
		if (id && ID.test(x)) return { target: id, byTitle: false };
		const ident = IDENTIFIER_RE.test(x) ? bySlug.get(x) : undefined;
		if (ident) return { target: ident, byTitle: true };
		const named = byName.get(norm(x));
		if (named?.length === 1) return { target: named[0], byTitle: true };
		if (named && named.length > 1) return { ambiguous: named };
		const t = bySlug.get(suggestIdentifier(x, '')) ?? byLegacySlug.get(slugOf(x, ''));
		return t ? { target: t, byTitle: true } : null;
	};
	/** how many targets carry this name: a link that names one of several must use the identifier */
	find.nameCount = (name: string) => byName.get(norm(name))?.length ?? 0;
	return find;
}

export interface Ambiguous {
	/** the name as written */
	name: string;
	candidates: LinkTarget[];
}

/** Calls fn for each link outside code (fenced blocks and `spans`), and splices in what it returns. */
function eachLink(markdown: string, fn: (m: { all: string; bang: string; target: string; label: string | undefined; legacy: boolean }) => string): string {
	const lines = markdown.split('\n');
	let fence: string | null = null;
	for (let i = 0; i < lines.length; i++) {
		const f = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
		if (fence) {
			if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
			continue;
		}
		if (f) {
			fence = f[1];
			continue;
		}
		if (!lines[i].includes('[[') && !lines[i].includes('((')) continue;
		// leave `code spans` alone
		lines[i] = lines[i]
			.split(/(`+[^`]*`+)/)
			.map((part, k) =>
				k % 2
					? part
					: part.replace(LINK, (all, bang: string, bt: string | undefined, bl: string | undefined, pt: string | undefined, pl: string | undefined, at: number, whole: string) => {
							if (at > 0 && whole[at - 1] === '\\') return all;
							const legacy = bt !== undefined;
							return fn({ all, bang, target: (legacy ? bt : pt)!, label: legacy ? bl : pl, legacy });
						})
			)
			.join('');
	}
	return lines.join('\n');
}

/**
 * Replace name links with id links. `unresolved` lists the names that matched
 * nothing; `ambiguous` the names that match several entries (left as text
 * until the author picks one by its identifier).
 * Many documents against the same targets (an import): pass titleIndex(targets) once instead of the list.
 */
export function resolveTitleLinks(markdown: string, targets: LinkTarget[] | ReturnType<typeof titleIndex>): { text: string; unresolved: string[]; ambiguous: Ambiguous[] } {
	const unresolved: string[] = [];
	const ambiguous: Ambiguous[] = [];
	if (!markdown.includes('[[') && !markdown.includes('((')) return { text: markdown, unresolved, ambiguous };
	const find = typeof targets === 'function' ? targets : titleIndex(targets);
	const text = eachLink(markdown, ({ all, bang, target, label }) => {
		const hit = find(target);
		if (!hit || 'ambiguous' in hit) {
			// an id the author can't see is left to the parser, which keeps only its label
			if (!hit && ID.test(target.trim()) && /-/.test(target)) return all;
			if (hit) ambiguous.push({ name: target.trim(), candidates: hit.ambiguous });
			else unresolved.push(target.trim());
			// kept as typed, escaped so it reads as text
			return all.replace(/[[\]()|]/g, (c) => '\\' + c);
		}
		const lbl = label?.trim();
		if (bang) return `![[${hit.target.id}]]`;
		// a link whose words are just the entry's name shows its current name later; other wording is kept
		const keep = lbl && norm(lbl) !== norm(hit.target.name);
		return `[[${hit.target.id}${keep ? `|${lbl}` : ''}]]`;
	});
	return { text, unresolved, ambiguous };
}

/** What a link to this entry looks like when written by name: the identifier when the name alone is ambiguous. */
export function nameLink(t: { name: string; slug?: string }, ambiguous: boolean, label?: string | null, embed = false): string {
	const safe = (s: string) =>
		s
			.replace(/\s+/g, ' ')
			.replace(/\|/g, '/')
			.replace(/\(\(|\)\)/g, (m) => m[0])
			.trim();
	const name = t.name.replace(/\s+/g, ' ').trim();
	const lbl = label ? safe(label) : '';
	// a name that can't be written between (( )) is linked by its identifier too
	const awkward = /\||\(\(|\)\)/.test(name) || !name;
	if ((ambiguous || awkward) && t.slug) return `${embed ? '!' : ''}((${t.slug}${!embed ? `|${lbl || safe(name)}` : ''}))`;
	return `${embed ? '!' : ''}((${name}${lbl && !embed && norm(lbl) !== norm(name) ? `|${lbl}` : ''}))`;
}

/**
 * The reverse of resolveTitleLinks, for editors: `[[id|label]]` becomes
 * `((Name))` or `((Name|label))`, and `((identifier|Name))` when the name is
 * shared. Ids the lookup doesn't know (entries this author can't see) are
 * left as they are.
 */
export function toNameLinks(markdown: string, lookup: (id: string) => { name: string; slug?: string; ambiguous: boolean } | null): string {
	if (!markdown.includes('[[')) return markdown;
	return eachLink(markdown, ({ all, bang, target, label, legacy }) => {
		if (!legacy || !ID.test(target.trim())) return all;
		const t = lookup(target.trim());
		return t ? nameLink(t, t.ambiguous, label, !!bang) : all;
	});
}

/** A lookup for toNameLinks over these targets: ambiguous when another target has the same name. */
export function nameLookup(targets: LinkTarget[]) {
	const counts = new Map<string, number>();
	for (const t of targets) counts.set(norm(t.name), (counts.get(norm(t.name)) ?? 0) + 1);
	const byId = new Map(targets.map((t) => [t.id, t]));
	return (id: string) => {
		const t = byId.get(id);
		return t ? { name: t.name, slug: t.slug, ambiguous: (counts.get(norm(t.name)) ?? 0) > 1 } : null;
	};
}

/** Name links in this text that match several entries, for the editor's warning. */
export function ambiguousLinks(markdown: string, targets: LinkTarget[] | ReturnType<typeof titleIndex>): Ambiguous[] {
	return resolveTitleLinks(markdown, targets).ambiguous;
}
