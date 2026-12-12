import { slugify as slugOf } from './slug';

// Title wikilinks, as in Obsidian: `[[The Lamplit Quay]]`, `[[Lamplit Quay|the quay]]`
// and `![[The Lamplit Quay]]` (embed). Stored documents keep ids only, so
// links survive renames: before parsing, each title is replaced by the id of
// the page it names. A link that names no page the author can see is kept as
// plain text, brackets and all, so nothing typed is lost.

export interface LinkTarget {
	id: string;
	name: string;
	slug?: string;
}

const LINK = /(!?)\[\[([^\[\]|\n]{1,200})(?:\|([^\[\]\n]{1,200}))?\]\]/g;
const ID = /^[a-z0-9-]{1,80}$/;

const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase();

export function titleIndex(targets: LinkTarget[]) {
	const byId = new Map(targets.map((t) => [t.id, t]));
	const byName = new Map<string, LinkTarget>();
	const bySlug = new Map<string, LinkTarget>();
	for (const t of targets) {
		if (!byName.has(norm(t.name))) byName.set(norm(t.name), t);
		if (t.slug && !bySlug.has(t.slug)) bySlug.set(t.slug, t);
	}
	return (raw: string): { target: LinkTarget; byTitle: boolean } | null => {
		const x = raw.trim();
		const id = byId.get(x);
		if (id && ID.test(x)) return { target: id, byTitle: false };
		const t = byName.get(norm(x)) ?? bySlug.get(slugOf(x, ''));
		return t ? { target: t, byTitle: true } : null;
	};
}

/**
 * Replace title links with id links. `unresolved` lists the titles that matched nothing.
 * Many documents against the same targets (an import): pass titleIndex(targets) once instead of the list.
 */
export function resolveTitleLinks(markdown: string, targets: LinkTarget[] | ReturnType<typeof titleIndex>): { text: string; unresolved: string[] } {
	const find = typeof targets === 'function' ? targets : titleIndex(targets);
	const unresolved: string[] = [];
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
		// leave `code spans` alone
		lines[i] = lines[i]
			.split(/(`+[^`]*`+)/)
			.map((part, k) =>
				k % 2
					? part
					: part.replace(LINK, (all, bang: string, name: string, label: string | undefined, at: number, whole: string) => {
							if (at > 0 && whole[at - 1] === '\\') return all;
							const hit = find(name);
							if (!hit) {
								// an id the author can't see is left to the parser, which keeps only its label
								if (ID.test(name.trim())) return all;
								unresolved.push(name.trim());
								return `${bang}\\[\\[${name}${label ? `|${label}` : ''}\\]\\]`;
							}
							if (bang) return `![[${hit.target.id}]]`;
							// a link that just names the page shows its current title; other wording is kept
							return `[[${hit.target.id}${label ? `|${label}` : ''}]]`;
						})
			)
			.join('');
	}
	return { text: lines.join('\n'), unresolved };
}
