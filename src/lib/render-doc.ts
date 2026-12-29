import { mediaKind } from './media';
import { slugify } from './richtext';
import type { BlockNode, DocNode, EntryRef, InlineNode, RichBlock, Segment } from './types';

// Turn a stored document into what one reader may see. The server uses it with
// the real access rules (see renderDoc in #lib/server/views); the Markdown
// editor's live preview uses it in the browser with the GM's own entry list.

export interface RenderOptions {
	/** the entry a reference points at, or null when this reader can't see it */
	resolve: (id: string) => EntryRef | null;
	/** the URL of an image, video or audio file uploaded to the campaign */
	asset: (file: string) => string;
	/** GM secrets are only included when true */
	gm: boolean;
	/** drop the text of references this reader can't open (it usually names the entry) */
	hideLabels?: boolean;
	/** the summary shown on an embedded page's card */
	summary?: (id: string) => string;
}

export function renderRich(d: DocNode, opt: RenderOptions): RichBlock[] {
	const seen = new Map<string, number>();
	const notes: Segment[][] = [];
	const anchor = (segs: Segment[]) => {
		const base = slugify(segs.map((s) => (s.t === 'text' ? s.text : s.t === 'link' || s.t === 'hidden' ? (s.label ?? '') : '')).join(''));
		const n = seen.get(base) ?? 0;
		seen.set(base, n + 1);
		return n ? `${base}-${n + 1}` : base;
	};
	const inl = (nodes: InlineNode[]): Segment[] =>
		nodes.map((n): Segment => {
			if (n.type === 'text') {
				const seg: Segment = { t: 'text', text: n.text };
				for (const m of n.marks ?? []) {
					if (m.type === 'bold') seg.bold = true;
					else if (m.type === 'italic') seg.italic = true;
					else if (m.type === 'underline') seg.underline = true;
					else if (m.type === 'strike') seg.strike = true;
					else if (m.type === 'code') seg.code = true;
					else if (m.type === 'highlight') seg.highlight = true;
					else if (m.type === 'superscript') seg.sup = true;
					else if (m.type === 'subscript') seg.sub = true;
					else if (m.type === 'link' && m.attrs?.href) seg.href = m.attrs.href;
				}
				return seg;
			}
			if (n.type === 'hardBreak') return { t: 'br' };
			if (n.type === 'footnote') {
				notes.push([]); // reserve the number first so notes inside notes can't reorder
				const k = notes.length;
				notes[k - 1] = inl(n.content.filter((c) => c.type !== 'footnote'));
				return { t: 'fn', n: k };
			}
			const target = n.attrs.entryId ? opt.resolve(n.attrs.entryId) : null;
			if (target) return { t: 'link', ref: target, label: n.attrs.label ?? target.name };
			return opt.hideLabels ? { t: 'hidden', label: null } : { t: 'hidden', label: n.attrs.label };
		});
	const blocks = (list: BlockNode[]): RichBlock[] =>
		list.flatMap((b): RichBlock[] => {
			switch (b.type) {
				case 'paragraph':
					return [b.attrs?.textAlign ? { t: 'p', align: b.attrs.textAlign, segs: inl(b.content) } : { t: 'p', segs: inl(b.content) }];
				case 'heading': {
					const segs = inl(b.content);
					return [{ t: 'h', level: b.attrs.level, align: b.attrs.textAlign, segs, anchor: anchor(segs) }];
				}
				case 'bulletList':
					return [{ t: 'ul', items: b.content.map((li) => blocks(li.content)) }];
				case 'orderedList':
					return [{ t: 'ol', start: b.attrs?.start ?? 1, items: b.content.map((li) => blocks(li.content)) }];
				case 'taskList':
					return [{ t: 'tasks', items: b.content.map((li) => ({ checked: li.attrs.checked, blocks: blocks(li.content) })) }];
				case 'blockquote':
					return [{ t: 'quote', cite: b.attrs?.cite, blocks: blocks(b.content) }];
				case 'codeBlock':
					return [{ t: 'code', text: b.content.map((c) => c.text).join(''), lang: b.attrs?.language }];
				case 'image':
					return [{ t: 'img', url: opt.asset(b.attrs.src), alt: b.attrs.alt, caption: b.attrs.caption, align: b.attrs.align ?? 'center' }];
				case 'media':
					return [{ t: 'media', kind: mediaKind(b.attrs.src) ?? 'video', url: opt.asset(b.attrs.src), title: b.attrs.alt, caption: b.attrs.caption, align: b.attrs.align ?? 'center' }];
				case 'table':
					return [
						{
							t: 'table',
							rows: b.content.map((r) => ({
								header: r.content.length > 0 && r.content.every((c) => c.type === 'tableHeader'),
								cells: r.content.map((c) => c.content.flatMap((p, i) => (i ? [{ t: 'text', text: ' ' } as Segment, ...inl(p.content)] : inl(p.content))))
							}))
						}
					];
				case 'callout':
					return [{ t: 'callout', tone: b.attrs.tone, title: b.attrs.title, blocks: blocks(b.content) }];
				case 'spoiler':
					return [{ t: 'spoiler', label: b.attrs.label, blocks: blocks(b.content) }];
				case 'secret':
					return opt.gm ? [{ t: 'secret', blocks: blocks(b.content) }] : [];
				case 'details':
					return [{ t: 'details', summary: b.attrs.summary, open: !!b.attrs.open, blocks: blocks(b.content) }];
				case 'infobox':
					return [{ t: 'infobox', title: b.attrs.title, side: b.attrs.side ?? 'right', fold: b.attrs.fold ?? 'none', blocks: blocks(b.content) }];
				case 'horizontalRule':
					return [{ t: 'hr' }];
				case 'columns':
					return [{ t: 'cols', cols: b.content.map((c) => blocks(c.content)) }];
				case 'embed': {
					const ref = opt.resolve(b.attrs.entryId);
					return ref ? [{ t: 'embed', ref, summary: opt.summary?.(ref.id) ?? '' }] : [];
				}
				case 'toc':
					return [{ t: 'toc', items: [] }];
				default:
					return [];
			}
		});
	const out = blocks(d.content ?? []);
	// a table of contents lists every heading this reader gets (not an infobox's: those label its sections)
	const heads: { level: 2 | 3 | 4; anchor: string; text: string }[] = [];
	const tocs: { items: typeof heads }[] = [];
	const walk = (list: RichBlock[]) => {
		for (const b of list) {
			if (b.t === 'h') heads.push({ level: b.level, anchor: b.anchor, text: b.segs.map((x) => (x.t === 'text' ? x.text : x.t === 'link' ? x.label : x.t === 'hidden' ? (x.label ?? '') : '')).join('') });
			else if (b.t === 'toc') tocs.push(b);
			else if (b.t === 'ul' || b.t === 'ol' || b.t === 'cols') (b.t === 'cols' ? b.cols : b.items).forEach(walk);
			else if (b.t === 'quote' || b.t === 'callout' || b.t === 'spoiler' || b.t === 'details' || b.t === 'secret') walk(b.blocks);
		}
	};
	walk(out);
	for (const t of tocs) t.items = heads;
	if (notes.length) out.push({ t: 'notes', items: notes });
	return out;
}
