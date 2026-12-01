import type { BlockNode, CalloutTone, ColumnNode, DocNode, InlineNode, ListItemNode, MarkType, ParagraphNode, TableRowNode, TextAlign } from './types';

// Rich text helpers. Documents are Tiptap-compatible JSON (see DocNode in
// #lib/types); nothing here produces or accepts HTML.
//
// `doc()` turns an author-friendly shorthand into a document. It is used by
// the seed, the tests and the homepage builder's text blocks, and `toShorthand`
// turns a document back into the same shorthand so the builder can edit it.
//
// Shorthand (one block per blank-line-separated chunk):
//   ## Heading / ### Smaller / #### Smallest
//   - bullet item            1. numbered item
//   > quotation              > — Attribution (last line)
//   ---                      (divider)
//   ![Alt text](file.png "Caption"){wide}   (an image uploaded to this campaign)
//   | A | B |                (table; a |---| line makes the row above a header)
//   {center} paragraph       ({left} {right} {justify} too)
//   :::callout lore Title    ...  :::      (tones: note lore warning danger success)
//   :::spoiler Label         ...  :::
//   :::details Summary       ...  :::      (collapsible section)
//   :::columns  ... +++ ...  :::           (side-by-side columns)
// Inline: **bold**, _italic_, ++underline++, ~~strike~~, `code`, [[entry-id]] or [[entry-id|label]].

export const CALLOUT_TONES: CalloutTone[] = ['note', 'lore', 'warning', 'danger', 'success'];
const ALIGNS: TextAlign[] = ['left', 'center', 'right', 'justify'];
const IMAGE_NAME = /^[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/;
const ENTRY_ID = /^[a-z0-9-]{1,80}$/;
const MAX_DEPTH = 6;

// ---------- shorthand → document ----------

export function doc(src: string): DocNode {
	const lines = (src ?? '').replace(/\r\n?/g, '\n').split('\n');
	return { type: 'doc', content: parseBlocks(lines, 0) };
}

function parseBlocks(lines: string[], depth: number): BlockNode[] {
	const out: BlockNode[] = [];
	let i = 0;
	const chunk: string[] = [];
	const flush = () => {
		if (chunk.length) out.push(...parseChunk(chunk.splice(0), depth));
	};
	while (i < lines.length) {
		const line = lines[i];
		const open = /^\s*:::(callout|spoiler|details|columns)\b\s*(.*)$/.exec(line);
		if (open && depth < MAX_DEPTH) {
			flush();
			// find the matching close, counting nested openers
			let level = 1;
			let j = i + 1;
			for (; j < lines.length; j++) {
				if (/^\s*:::(callout|spoiler|details|columns)\b/.test(lines[j])) level++;
				else if (/^\s*:::\s*$/.test(lines[j]) && --level === 0) break;
			}
			const inner = lines.slice(i + 1, j);
			out.push(container(open[1], open[2].trim(), inner, depth + 1));
			i = j + 1;
			continue;
		}
		if (!line.trim()) flush();
		else {
			// A heading or rule stands alone, and a change of line type (list to
			// paragraph, quote to table...) starts a new block, so authors don't
			// need blank lines between "### Title" and the list under it.
			const k = lineKind(line);
			if (chunk.length && (k === 'h' || k === 'hr' || lineKind(chunk[chunk.length - 1]) !== k)) flush();
			chunk.push(line);
			if (k === 'h' || k === 'hr') flush();
		}
		i++;
	}
	flush();
	return out;
}

function lineKind(l: string): 'h' | 'hr' | 'ul' | 'ol' | 'quote' | 'table' | 'p' {
	if (/^\s*#{1,4}\s+/.test(l)) return 'h';
	if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) return 'hr';
	if (/^\s*[-*]\s+/.test(l)) return 'ul';
	if (/^\s*\d+[.)]\s+/.test(l)) return 'ol';
	if (/^\s*>/.test(l)) return 'quote';
	if (/^\s*\|.*\|\s*$/.test(l)) return 'table';
	return 'p';
}

function container(kind: string, arg: string, inner: string[], depth: number): BlockNode {
	if (kind === 'columns') {
		const cols: ColumnNode[] = [];
		let cur: string[] = [];
		let level = 0;
		for (const l of inner) {
			if (/^\s*:::(callout|spoiler|details|columns)\b/.test(l)) level++;
			else if (/^\s*:::\s*$/.test(l)) level--;
			if (level === 0 && /^\s*\+\+\+\s*$/.test(l)) {
				cols.push({ type: 'column', content: parseBlocks(cur, depth) });
				cur = [];
			} else cur.push(l);
		}
		cols.push({ type: 'column', content: parseBlocks(cur, depth) });
		return { type: 'columns', content: cols.slice(0, 4) };
	}
	const content = parseBlocks(inner, depth);
	if (kind === 'callout') {
		const [first, ...rest] = arg.split(/\s+/);
		const tone = CALLOUT_TONES.includes(first as CalloutTone) ? (first as CalloutTone) : 'note';
		const title = (CALLOUT_TONES.includes(first as CalloutTone) ? rest.join(' ') : arg).trim();
		return { type: 'callout', attrs: title ? { tone, title } : { tone }, content };
	}
	if (kind === 'spoiler') return { type: 'spoiler', attrs: { label: arg || 'Spoiler' }, content };
	return { type: 'details', attrs: { summary: arg || 'More', open: false }, content };
}

function parseChunk(lines: string[], depth: number): BlockNode[] {
	const first = lines[0].trim();
	if (/^(-{3,}|\*{3,})$/.test(first) && lines.length === 1) return [{ type: 'horizontalRule' }];
	const h = /^(#{1,4})\s+(.*)$/.exec(first);
	if (h && lines.length === 1) {
		const { align, text } = alignOf(h[2]);
		const level = Math.min(4, Math.max(2, h[1].length === 1 ? 2 : h[1].length)) as 2 | 3 | 4;
		return [{ type: 'heading', attrs: align ? { level, textAlign: align } : { level }, content: inline(text) }];
	}
	if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
		return [{ type: 'bulletList', content: lines.map((l) => item(l.replace(/^\s*[-*]\s+/, ''))) }];
	}
	if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
		const start = parseInt(first, 10) || 1;
		return [{ type: 'orderedList', ...(start !== 1 ? { attrs: { start } } : {}), content: lines.map((l) => item(l.replace(/^\s*\d+[.)]\s+/, ''))) }];
	}
	if (lines.every((l) => /^\s*>/.test(l))) {
		const body = lines.map((l) => l.replace(/^\s*>\s?/, ''));
		let cite: string | undefined;
		const last = body[body.length - 1];
		if (body.length > 1 && /^(—|--)\s*/.test(last)) {
			cite = last.replace(/^(—|--)\s*/, '').trim();
			body.pop();
		}
		const content = parseBlocks(body, depth + 1);
		return [{ type: 'blockquote', ...(cite ? { attrs: { cite } } : {}), content }];
	}
	if (lines.every((l) => /^\s*\|.*\|\s*$/.test(l))) return [table(lines)];
	const img = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)(?:\{(center|wide|left|right)\})?$/.exec(first);
	if (img && lines.length === 1) {
		if (!IMAGE_NAME.test(img[2])) return [];
		const attrs: { src: string; alt: string; caption?: string; align?: 'center' | 'wide' | 'left' | 'right' } = { src: img[2], alt: img[1] };
		if (img[3]) attrs.caption = img[3];
		if (img[4]) attrs.align = img[4] as 'center';
		return [{ type: 'image', attrs }];
	}
	const { align, text } = alignOf(lines.map((l) => l.trim()).join(' '));
	return [para(text, align)];
}

function alignOf(text: string): { align: TextAlign | null; text: string } {
	const m = /^\{(left|center|right|justify)\}\s*/.exec(text);
	return m ? { align: m[1] as TextAlign, text: text.slice(m[0].length) } : { align: null, text };
}

function para(text: string, align: TextAlign | null = null): ParagraphNode {
	return align ? { type: 'paragraph', attrs: { textAlign: align }, content: inline(text) } : { type: 'paragraph', content: inline(text) };
}

function item(text: string): ListItemNode {
	return { type: 'listItem', content: [para(text)] };
}

function table(lines: string[]): BlockNode {
	const rows: TableRowNode[] = [];
	for (const l of lines) {
		const cells = l.trim().slice(1, -1).split('|').map((c) => c.trim());
		if (cells.every((c) => /^:?-{2,}:?$/.test(c))) {
			if (rows.length) rows[rows.length - 1].content.forEach((c) => (c.type = 'tableHeader'));
			continue;
		}
		rows.push({ type: 'tableRow', content: cells.map((c) => ({ type: 'tableCell', content: [para(c)] })) });
	}
	return { type: 'table', content: rows };
}

const INLINE =
	/\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]|\*\*([^*]+)\*\*|~~([^~]+)~~|\+\+([^+]+)\+\+|`([^`]+)`|(?<![\w])_([^_]+)_(?![\w])/g;

function inline(p: string): InlineNode[] {
	const out: InlineNode[] = [];
	let last = 0;
	const mark = (text: string, type: MarkType): InlineNode => ({ type: 'text', text, marks: [{ type }] });
	for (const m of p.matchAll(INLINE)) {
		if (m.index! > last) out.push({ type: 'text', text: p.slice(last, m.index) });
		if (m[1]) out.push({ type: 'ref', attrs: { entryId: m[1], label: m[2] ?? null } });
		else if (m[3]) out.push(mark(m[3], 'bold'));
		else if (m[4]) out.push(mark(m[4], 'strike'));
		else if (m[5]) out.push(mark(m[5], 'underline'));
		else if (m[6]) out.push(mark(m[6], 'code'));
		else if (m[7]) out.push(mark(m[7], 'italic'));
		last = m.index! + m[0].length;
	}
	if (last < p.length) out.push({ type: 'text', text: p.slice(last) });
	return out;
}

// ---------- document → shorthand ----------

export function toShorthand(d: DocNode | null | undefined): string {
	return d ? blocksToText(d.content) : '';
}

function blocksToText(blocks: BlockNode[]): string {
	return blocks.map(blockToText).filter((s) => s !== '').join('\n\n');
}

function inlineToText(nodes: InlineNode[]): string {
	return nodes
		.map((n) => {
			if (n.type === 'ref') return n.attrs.entryId ? `[[${n.attrs.entryId}${n.attrs.label ? `|${n.attrs.label}` : ''}]]` : (n.attrs.label ?? '');
			const m = n.marks?.[0]?.type;
			return m === 'bold' ? `**${n.text}**` : m === 'italic' ? `_${n.text}_` : m === 'underline' ? `++${n.text}++` : m === 'strike' ? `~~${n.text}~~` : m === 'code' ? `\`${n.text}\`` : n.text;
		})
		.join('');
}

function blockToText(b: BlockNode): string {
	switch (b.type) {
		case 'paragraph':
			return (b.attrs?.textAlign ? `{${b.attrs.textAlign}} ` : '') + inlineToText(b.content);
		case 'heading':
			return `${'#'.repeat(b.attrs.level)} ${b.attrs.textAlign ? `{${b.attrs.textAlign}} ` : ''}${inlineToText(b.content)}`;
		case 'bulletList':
			return b.content.map((li) => `- ${listItemText(li)}`).join('\n');
		case 'orderedList': {
			const start = b.attrs?.start ?? 1;
			return b.content.map((li, i) => `${start + i}. ${listItemText(li)}`).join('\n');
		}
		case 'blockquote':
			return (
				blocksToText(b.content)
					.split('\n')
					.map((l) => `> ${l}`.trimEnd())
					.join('\n') + (b.attrs?.cite ? `\n> — ${b.attrs.cite}` : '')
			);
		case 'image':
			return `![${b.attrs.alt}](${b.attrs.src}${b.attrs.caption ? ` "${b.attrs.caption}"` : ''})${b.attrs.align && b.attrs.align !== 'center' ? `{${b.attrs.align}}` : ''}`;
		case 'table': {
			const lines: string[] = [];
			for (const r of b.content) {
				lines.push(`| ${r.content.map((c) => c.content.map((p) => inlineToText(p.content)).join(' ')).join(' | ')} |`);
				if (r.content.some((c) => c.type === 'tableHeader')) lines.push(`| ${r.content.map(() => '---').join(' | ')} |`);
			}
			return lines.join('\n');
		}
		case 'callout':
			return `:::callout ${b.attrs.tone}${b.attrs.title ? ` ${b.attrs.title}` : ''}\n${blocksToText(b.content)}\n:::`;
		case 'spoiler':
			return `:::spoiler ${b.attrs.label}\n${blocksToText(b.content)}\n:::`;
		case 'details':
			return `:::details ${b.attrs.summary}\n${blocksToText(b.content)}\n:::`;
		case 'horizontalRule':
			return '---';
		case 'columns':
			return `:::columns\n${b.content.map((c) => blocksToText(c.content)).join('\n+++\n')}\n:::`;
	}
}

function listItemText(li: ListItemNode): string {
	return li.content.map((b) => (b.type === 'paragraph' ? inlineToText(b.content) : blockToText(b))).join(' ');
}

// ---------- validation of stored / submitted documents ----------

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Coerce any JSON into a valid document: unknown nodes and attributes are dropped. */
export function normalizeDoc(input: unknown): DocNode {
	const d = input as { type?: unknown; content?: unknown } | null;
	if (!d || d.type !== 'doc' || !Array.isArray(d.content)) return { type: 'doc', content: [] };
	return { type: 'doc', content: normBlocks(d.content, 0) };
}

function normInline(v: unknown): InlineNode[] {
	if (!Array.isArray(v)) return [];
	const out: InlineNode[] = [];
	for (const n of v.slice(0, 2000)) {
		if (n?.type === 'text' && typeof n.text === 'string') {
			const marks = Array.isArray(n.marks)
				? n.marks.filter((m: { type?: unknown }) => ['bold', 'italic', 'underline', 'strike', 'code'].includes(m?.type as string)).map((m: { type: MarkType }) => ({ type: m.type }))
				: [];
			out.push(marks.length ? { type: 'text', text: n.text.slice(0, 20000), marks } : { type: 'text', text: n.text.slice(0, 20000) });
		} else if (n?.type === 'ref') {
			const id = typeof n.attrs?.entryId === 'string' && ENTRY_ID.test(n.attrs.entryId) ? n.attrs.entryId : null;
			const label = typeof n.attrs?.label === 'string' ? n.attrs.label.slice(0, 200) : null;
			out.push({ type: 'ref', attrs: { entryId: id, label } });
		}
	}
	return out;
}

function normPara(n: { attrs?: { textAlign?: unknown }; content?: unknown }): ParagraphNode {
	const align = ALIGNS.includes(n.attrs?.textAlign as TextAlign) ? (n.attrs!.textAlign as TextAlign) : null;
	return align ? { type: 'paragraph', attrs: { textAlign: align }, content: normInline(n.content) } : { type: 'paragraph', content: normInline(n.content) };
}

function normBlocks(v: unknown, depth: number): BlockNode[] {
	if (!Array.isArray(v) || depth > MAX_DEPTH) return [];
	const out: BlockNode[] = [];
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	for (const n of v.slice(0, 1000) as any[]) {
		switch (n?.type) {
			case 'paragraph':
				out.push(normPara(n));
				break;
			case 'heading': {
				const level = [2, 3, 4].includes(n.attrs?.level) ? n.attrs.level : n.attrs?.level === 1 ? 2 : 3;
				const align = ALIGNS.includes(n.attrs?.textAlign) ? n.attrs.textAlign : undefined;
				out.push({ type: 'heading', attrs: align ? { level, textAlign: align } : { level }, content: normInline(n.content) });
				break;
			}
			case 'bulletList':
			case 'orderedList': {
				const items: ListItemNode[] = (Array.isArray(n.content) ? n.content : [])
					.filter((li: { type?: string }) => li?.type === 'listItem')
					.map((li: { content?: unknown }) => ({ type: 'listItem', content: normBlocks(li.content, depth + 1) }));
				if (n.type === 'bulletList') out.push({ type: 'bulletList', content: items });
				else {
					const start = Number.isInteger(n.attrs?.start) && n.attrs.start > 1 ? Math.min(n.attrs.start, 9999) : null;
					out.push(start ? { type: 'orderedList', attrs: { start }, content: items } : { type: 'orderedList', content: items });
				}
				break;
			}
			case 'blockquote': {
				const cite = str(n.attrs?.cite, 200);
				out.push(cite ? { type: 'blockquote', attrs: { cite }, content: normBlocks(n.content, depth + 1) } : { type: 'blockquote', content: normBlocks(n.content, depth + 1) });
				break;
			}
			case 'image': {
				const src = str(n.attrs?.src, 100);
				if (!IMAGE_NAME.test(src)) break;
				const align = ['center', 'wide', 'left', 'right'].includes(n.attrs?.align) ? n.attrs.align : undefined;
				const caption = str(n.attrs?.caption, 300);
				out.push({ type: 'image', attrs: { src, alt: str(n.attrs?.alt, 300), ...(caption ? { caption } : {}), ...(align ? { align } : {}) } });
				break;
			}
			case 'table': {
				const rows: TableRowNode[] = (Array.isArray(n.content) ? n.content : [])
					.slice(0, 200)
					.filter((r: { type?: string }) => r?.type === 'tableRow')
					.map((r: { content?: unknown }) => ({
						type: 'tableRow',
						content: (Array.isArray(r.content) ? r.content : [])
							.slice(0, 12)
							.filter((c: { type?: string }) => c?.type === 'tableCell' || c?.type === 'tableHeader')
							.map((c: { type: 'tableCell' | 'tableHeader'; content?: unknown }) => ({
								type: c.type,
								content: (Array.isArray(c.content) ? c.content : []).filter((p: { type?: string }) => p?.type === 'paragraph').map(normPara)
							}))
					}));
				out.push({ type: 'table', content: rows });
				break;
			}
			case 'callout': {
				const tone = CALLOUT_TONES.includes(n.attrs?.tone) ? n.attrs.tone : 'note';
				const title = str(n.attrs?.title, 200);
				out.push({ type: 'callout', attrs: title ? { tone, title } : { tone }, content: normBlocks(n.content, depth + 1) });
				break;
			}
			case 'spoiler':
				out.push({ type: 'spoiler', attrs: { label: str(n.attrs?.label, 200) || 'Spoiler' }, content: normBlocks(n.content, depth + 1) });
				break;
			case 'details':
				out.push({ type: 'details', attrs: { summary: str(n.attrs?.summary, 200) || 'More', open: n.attrs?.open === true }, content: normBlocks(n.content, depth + 1) });
				break;
			case 'horizontalRule':
				out.push({ type: 'horizontalRule' });
				break;
			case 'columns': {
				const cols: ColumnNode[] = (Array.isArray(n.content) ? n.content : [])
					.slice(0, 4)
					.filter((c: { type?: string }) => c?.type === 'column')
					.map((c: { content?: unknown }) => ({ type: 'column', content: normBlocks(c.content, depth + 1) }));
				if (cols.length) out.push({ type: 'columns', content: cols });
				break;
			}
		}
	}
	return out;
}

// ---------- reading ----------

/** Every inline run in a document, depth first. */
export function* inlineNodes(d: DocNode): Generator<InlineNode> {
	const walk = function* (blocks: BlockNode[]): Generator<InlineNode> {
		for (const b of blocks) {
			switch (b.type) {
				case 'paragraph':
				case 'heading':
					yield* b.content;
					break;
				case 'bulletList':
				case 'orderedList':
					for (const li of b.content) yield* walk(li.content);
					break;
				case 'table':
					for (const r of b.content) for (const c of r.content) yield* walk(c.content);
					break;
				case 'columns':
					for (const c of b.content) yield* walk(c.content);
					break;
				case 'blockquote':
				case 'callout':
				case 'spoiler':
				case 'details':
					yield* walk(b.content);
					break;
			}
		}
	};
	yield* walk(d.content ?? []);
}

/** Ids referenced anywhere in a document. */
export function refIds(d: DocNode): string[] {
	const ids: string[] = [];
	for (const n of inlineNodes(d)) if (n.type === 'ref' && n.attrs.entryId) ids.push(n.attrs.entryId);
	return ids;
}

/** Plain text, with references shown by label or a resolver. */
export function plainText(d: DocNode, resolve: (id: string) => string | null = () => null): string {
	const block = (b: BlockNode): string => {
		switch (b.type) {
			case 'paragraph':
			case 'heading':
				return b.content
					.map((n) => (n.type === 'text' ? n.text : (n.attrs.label ?? (n.attrs.entryId ? resolve(n.attrs.entryId) : null) ?? 'Unknown')))
					.join('');
			case 'bulletList':
			case 'orderedList':
				return b.content.map((li) => li.content.map(block).join(' ')).join('\n');
			case 'table':
				return b.content.map((r) => r.content.map((c) => c.content.map(block).join(' ')).join('\t')).join('\n');
			case 'columns':
				return b.content.map((c) => c.content.map(block).join('\n\n')).join('\n\n');
			case 'blockquote':
			case 'callout':
			case 'details':
				return b.content.map(block).join('\n\n');
			case 'spoiler':
				return ''; // never leak spoilers into summaries or search
			case 'image':
				return b.attrs.caption ?? '';
			case 'horizontalRule':
				return '';
		}
	};
	return (d.content ?? []).map(block).filter(Boolean).join('\n\n');
}

/** A URL-safe anchor for a heading. */
export function slugify(s: string): string {
	return (
		s
			.toLocaleLowerCase()
			.normalize('NFKD')
			.replace(/[̀-ͯ]/g, '')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, 60) || 'section'
	);
}

/** Parse shorthand and keep only references `allowed` accepts; the rest become plain text (their label). */
export function docFromShorthand(src: string, allowed: (id: string) => boolean): DocNode {
	if (!src.trim()) return { type: 'doc', content: [] };
	const d = doc(src);
	const strip = (nodes: InlineNode[]): InlineNode[] =>
		nodes.map((n) => (n.type === 'ref' && n.attrs.entryId && !allowed(n.attrs.entryId) ? { type: 'text', text: n.attrs.label ?? '' } : n));
	const walk = (blocks: BlockNode[]): void => {
		for (const b of blocks) {
			switch (b.type) {
				case 'paragraph':
				case 'heading':
					b.content = strip(b.content);
					break;
				case 'bulletList':
				case 'orderedList':
					for (const li of b.content) walk(li.content);
					break;
				case 'table':
					for (const r of b.content) for (const c of r.content) walk(c.content);
					break;
				case 'columns':
					for (const c of b.content) walk(c.content);
					break;
				case 'blockquote':
				case 'callout':
				case 'spoiler':
				case 'details':
					walk(b.content);
					break;
			}
		}
	};
	walk(d.content);
	return d;
}
