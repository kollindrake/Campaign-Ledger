import type { DocNode, InlineNode, ParagraphNode } from './types';

/**
 * Author-friendly shorthand → Tiptap-compatible JSON.
 * Paragraphs are separated by blank lines. `[[id]]` or `[[id|label]]` makes a
 * reference node, `**bold**` and `_italic_` make marks. Used by the seed and tests.
 */
export function doc(src: string): DocNode {
	const content: ParagraphNode[] = src
		.trim()
		.split(/\n\s*\n/)
		.map((p) => ({ type: 'paragraph', content: inline(p.replace(/\s*\n\s*/g, ' ')) }));
	return { type: 'doc', content };
}

function inline(p: string): InlineNode[] {
	const out: InlineNode[] = [];
	const re = /\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]|\*\*([^*]+)\*\*|_([^_]+)_/g;
	let last = 0;
	for (const m of p.matchAll(re)) {
		if (m.index! > last) out.push({ type: 'text', text: p.slice(last, m.index) });
		if (m[1]) out.push({ type: 'ref', attrs: { entryId: m[1], label: m[2] ?? null } });
		else if (m[3]) out.push({ type: 'text', text: m[3], marks: [{ type: 'bold' }] });
		else if (m[4]) out.push({ type: 'text', text: m[4], marks: [{ type: 'italic' }] });
		last = m.index! + m[0].length;
	}
	if (last < p.length) out.push({ type: 'text', text: p.slice(last) });
	return out;
}

/** Ids referenced anywhere in a document. */
export function refIds(d: DocNode): string[] {
	const ids: string[] = [];
	for (const p of d.content) for (const n of p.content) if (n.type === 'ref' && n.attrs.entryId) ids.push(n.attrs.entryId);
	return ids;
}

/** Plain text, with references shown by label or a resolver. */
export function plainText(d: DocNode, resolve: (id: string) => string | null = () => null): string {
	return d.content
		.map((p) =>
			p.content
				.map((n) => (n.type === 'text' ? n.text : (n.attrs.label ?? (n.attrs.entryId ? resolve(n.attrs.entryId) : null) ?? 'Unknown')))
				.join('')
		)
		.join('\n\n');
}
