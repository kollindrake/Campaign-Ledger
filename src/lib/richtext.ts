import type { DocNode, InlineNode, ParagraphNode } from './types';

/**
 * Author-friendly shorthand → Tiptap-compatible JSON.
 * Paragraphs are separated by blank lines. `[[id]]` or `[[id|label]]` makes a
 * reference node, `**bold**` and `_italic_` make marks. Used by the seed and tests.
 */
export function doc(src: string): DocNode {
	const trimmed = src.trim();
	if (!trimmed) return { type: 'doc', content: [] };
	const content: ParagraphNode[] = trimmed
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

/** Serialize a DocNode back into author shorthand for editing. */
export function toSource(d: DocNode): string {
	return d.content
		.map((p) =>
			p.content
				.map((n) => {
					if (n.type === 'ref') {
						if (!n.attrs.entryId) return n.attrs.label ?? '';
						return n.attrs.label ? `[[${n.attrs.entryId}|${n.attrs.label}]]` : `[[${n.attrs.entryId}]]`;
					}
					let text = n.text;
					const marks = n.marks?.map((m) => m.type) ?? [];
					if (marks.includes('bold')) text = `**${text}**`;
					if (marks.includes('italic')) text = `_${text}_`;
					return text;
				})
				.join('')
		)
		.join('\n\n');
}
