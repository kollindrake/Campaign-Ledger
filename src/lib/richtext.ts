import type {
	BlockNode,
	CalloutTone,
	ColumnNode,
	DocNode,
	ImageAttrs,
	InfoboxAttrs,
	InlineNode,
	ListItemNode,
	Mark,
	MarkType,
	ParagraphNode,
	TableRowNode,
	TaskItemNode,
	TextAlign
} from './types';
import { mediaKind } from './media';

// Rich text helpers. Documents are Tiptap-compatible JSON (see DocNode in
// #lib/types); nothing here produces or accepts HTML.
//
// Authors write Ledger Markdown: `doc()` parses it into a document and
// `toMarkdown()` writes a document back out, so the same text can be edited as
// often as you like (doc(toMarkdown(d)) gives d back). It is used by the entry
// editor, the seed, the tests and the homepage builder.
//
// Blocks (separated by a blank line, or by a change of kind):
//   # Heading / ## Heading / ### Smaller / #### Smallest   (the page title is the only h1)
//   - bullet   1. numbered   - [ ] task   - [x] done      (indent two spaces to nest)
//   > quotation              > — Attribution (last line)
//   ```lang … ```            code block
//   ---                      divider
//   ![Alt text](file.png "Caption"){wide}   an image uploaded to this campaign ({left} or {right}: a framed
//                            picture beside the text that follows)
//   ![Title](file.mp4 "Caption"){wide}   a video or audio file uploaded to this campaign, same options
//   | A | B |                table; a | --- | line makes the row above a header
//   {center} paragraph       ({left} {right} {justify} too; also after ## )
//   :::callout lore Title    … :::   (tones: note lore warning danger success; :::aside is the same)
//   :::spoiler Label         … :::
//   :::details Summary       … :::   (collapsible; add {open} to start it open)
//   :::infobox Title         … :::   (a box beside the text; add {left} or {full}, and {foldable} or {folded}.
//                            Inside: | Label | Value | rows (<br> breaks a line in any table cell), ## section,
//                            #### shaded line, :::details for a section that folds, an image, centred paragraphs)
//   :::secret                … :::   (GM only: players never receive it)
//   :::columns … +++ … :::            (side-by-side columns, up to four)
//   [^1]: Footnote text      (anywhere, on its own line)
// Inline:
//   **bold**  *italic* or _italic_  ++underline++  ~~strike~~  ==highlight==
//   ^superscript^  ~subscript~  `code`  [text](https://…)  [[entry-id|label]]
//   (authors write ((Entry name)) or ((unique_identifier|label)): see #lib/wikilinks,
//   which turns those into [[entry-id|label]] before parsing)
//   [^1] footnote marker; a line ending in \ breaks the line; \* is a literal *.

export const CALLOUT_TONES: CalloutTone[] = ['note', 'lore', 'warning', 'danger', 'success'];
const ALIGNS: TextAlign[] = ['left', 'center', 'right', 'justify'];
const IMAGE_NAME = /^[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/;
const ENTRY_ID = /^[a-z0-9-]{1,80}$/;
const MAX_DEPTH = 6;
const MARK_ORDER: MarkType[] = ['link', 'bold', 'italic', 'underline', 'strike', 'highlight', 'superscript', 'subscript', 'code'];
/** Link targets a reader can follow safely: web, mail, in-app paths and anchors. Never javascript: or data:. */
const SAFE_HREF = /^(https?:\/\/[^\s<>"'`]+|mailto:[^\s<>"'`]+|\/(?![/\\])[^\s<>"'`]*|#[\w-]+)$/i;
export const safeHref = (href: string): string | null => (typeof href === 'string' && href.length <= 2000 && SAFE_HREF.test(href) ? href : null);

// ---------- Markdown → document ----------

interface Ctx {
	depth: number;
	notes: Map<string, string>;
	inNote: boolean;
	/** inside a table cell, where <br> breaks the line */
	inCell?: boolean;
}

export function doc(src: string): DocNode {
	const notes = new Map<string, string>();
	const lines = extractNotes(
		(src ?? '')
			.replace(/\r\n?/g, '\n')
			.split('\n')
			.map((l) => l.replace(/^\t+/, (t) => '    '.repeat(t.length))),
		notes
	);
	return { type: 'doc', content: parseBlocks(lines, { depth: 0, notes, inNote: false }) };
}

/** The Markdown parser's name for what the codebase used to call shorthand. */
export const fromMarkdown = doc;

const FENCE = /^(\s*)(`{3,}|~{3,})\s*([\w+#.-]{0,30})\s*$/;
const OPEN = /^\s*:::(callout|aside|spoiler|details|columns|secret|infobox)(?![\w-])\s*(.*)$/;
const CLOSE = /^\s*:::\s*$/;
const NOTE_DEF = /^\[\^([^\]\s]{1,40})\]:\s?(.*)$/;

/** Footnote definitions may sit anywhere; collect them (outside code) and drop their lines. */
function extractNotes(lines: string[], notes: Map<string, string>): string[] {
	const out: string[] = [];
	let fence: string | null = null;
	for (const l of lines) {
		const f = FENCE.exec(l);
		if (fence) {
			if (f && f[2][0] === fence[0] && f[2].length >= fence.length && !f[3]) fence = null;
			out.push(l);
			continue;
		}
		if (f) fence = f[2];
		const m = fence ? null : NOTE_DEF.exec(l);
		if (m) {
			if (!notes.has(m[1])) notes.set(m[1], m[2].trim());
		} else out.push(l);
	}
	return out;
}

type Kind = 'blank' | 'h' | 'hr' | 'ul' | 'ol' | 'task' | 'quote' | 'table' | 'img' | 'embed' | 'toc' | 'fence' | 'open' | 'p';

const LIST = /^( *)([-*]|\d{1,9}[.)])(?: +|$)(.*)$/;
const IMG = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)(?:\{(center|wide|left|right)\})?\s*$/;

/** Read an image line; null when it isn't one, or doesn't name a campaign upload. */
export const imageAttrs = (line: string): ImageAttrs | null => fileLine(line, (f) => IMAGE_NAME.test(f));
/** Read a video or audio line, written like an image line. */
export const mediaAttrs = (line: string): ImageAttrs | null => fileLine(line, (f) => mediaKind(f) !== null);

function fileLine(line: string, accepts: (file: string) => boolean): ImageAttrs | null {
	const img = IMG.exec(line);
	if (!img || !accepts(img[2])) return null;
	const attrs: ImageAttrs = { src: img[2], alt: img[1] };
	if (img[3]) attrs.caption = img[3];
	if (img[4] && img[4] !== 'center') attrs.align = img[4] as ImageAttrs['align'];
	return attrs;
}

/** The reverse of imageAttrs and mediaAttrs. */
export function imageToMarkdown(a: ImageAttrs): string {
	const alt = a.alt.replace(/[\]\n]/g, ' ');
	const cap = a.caption?.replace(/["\n]/g, "'");
	return `![${alt}](${a.src}${cap ? ` "${cap}"` : ''})${a.align && a.align !== 'center' ? `{${a.align}}` : ''}`;
}

const HR = /^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const EMBED = /^\s*!\[\[([a-z0-9-]{1,80})(?:\|[^\]\n]{0,200})?\]\]\s*$/;
const TOC = /^\s*\[toc\]\s*$/i;

function lineKind(l: string): Kind {
	if (!l.trim()) return 'blank';
	if (FENCE.test(l)) return 'fence';
	if (OPEN.test(l)) return 'open';
	if (/^\s*#{1,6}(\s|$)/.test(l)) return 'h';
	if (HR.test(l)) return 'hr';
	const li = LIST.exec(l);
	if (li) {
		if (/\d/.test(li[2])) return 'ol';
		return /^\[[ xX]\](\s|$)/.test(li[3]) ? 'task' : 'ul';
	}
	if (/^\s*>/.test(l)) return 'quote';
	if (/^\s*\|.*\|\s*$/.test(l)) return 'table';
	if (IMG.test(l)) return 'img';
	if (EMBED.test(l)) return 'embed';
	if (TOC.test(l)) return 'toc';
	return 'p';
}

const indentOf = (l: string) => /^ */.exec(l)![0].length;

function parseBlocks(lines: string[], ctx: Ctx): BlockNode[] {
	const out: BlockNode[] = [];
	let i = 0;
	while (i < lines.length) {
		const line = lines[i];
		const kind = lineKind(line);
		if (kind === 'blank') {
			i++;
			continue;
		}
		if (kind === 'fence') {
			const [, ind, mark, lang] = FENCE.exec(line)!;
			const body: string[] = [];
			let j = i + 1;
			for (; j < lines.length; j++) {
				const f = FENCE.exec(lines[j]);
				if (f && f[2][0] === mark[0] && f[2].length >= mark.length && !f[3]) break;
				body.push(lines[j].replace(new RegExp(`^ {0,${ind.length}}`), ''));
			}
			out.push({ type: 'codeBlock', ...(lang ? { attrs: { language: lang } } : {}), content: body.length ? [{ type: 'text', text: body.join('\n') }] : [] });
			i = j + 1;
			continue;
		}
		if (kind === 'open') {
			const open = OPEN.exec(line)!;
			let level = 1;
			let fence: string | null = null;
			let j = i + 1;
			for (; j < lines.length; j++) {
				const f = FENCE.exec(lines[j]);
				if (fence) {
					if (f && f[2][0] === fence[0] && !f[3]) fence = null;
					continue;
				}
				if (f) fence = f[2];
				else if (OPEN.test(lines[j])) level++;
				else if (CLOSE.test(lines[j]) && --level === 0) break;
			}
			const inner = lines.slice(i + 1, j);
			if (ctx.depth < MAX_DEPTH) out.push(container(open[1], open[2].trim(), inner, { ...ctx, depth: ctx.depth + 1 }));
			else out.push(...parseBlocks(inner, ctx));
			i = j + 1;
			continue;
		}
		if (kind === 'h') {
			const h = /^\s*(#{1,6})(?:\s+(.*?))?\s*$/.exec(line)!;
			const { align, text } = alignOf(h[2] ?? '');
			const n = h[1].length;
			const level = (n <= 2 ? 2 : n === 3 ? 3 : 4) as 2 | 3 | 4;
			out.push({ type: 'heading', attrs: align ? { level, textAlign: align } : { level }, content: inline(text, ctx) });
			i++;
			continue;
		}
		if (kind === 'hr') {
			out.push({ type: 'horizontalRule' });
			i++;
			continue;
		}
		if (kind === 'embed') {
			out.push({ type: 'embed', attrs: { entryId: EMBED.exec(line)![1] } });
			i++;
			continue;
		}
		if (kind === 'toc') {
			out.push({ type: 'toc' });
			i++;
			continue;
		}
		if (kind === 'img') {
			const attrs = imageAttrs(line);
			const media = attrs ? null : mediaAttrs(line);
			if (attrs) out.push({ type: 'image', attrs });
			else if (media) out.push({ type: 'media', attrs: media });
			else out.push(para(line.trim(), null, ctx)); // only campaign uploads are shown; keep the text so nothing is lost
			i++;
			continue;
		}
		if (kind === 'ul' || kind === 'ol' || kind === 'task') {
			const r = parseList(lines, i, kind, ctx);
			out.push(r.node);
			i = r.next;
			continue;
		}
		if (kind === 'quote') {
			const body: string[] = [];
			while (i < lines.length && lineKind(lines[i]) === 'quote') body.push(lines[i++].replace(/^\s*>\s?/, ''));
			let cite: string | undefined;
			const last = body[body.length - 1];
			if (body.length > 1 && /^(—|--)\s*\S/.test(last)) {
				cite = last.replace(/^(—|--)\s*/, '').trim().slice(0, 200);
				body.pop();
			}
			const content = ctx.depth < MAX_DEPTH ? parseBlocks(body, { ...ctx, depth: ctx.depth + 1 }) : [para(body.join(' '), null, ctx)];
			out.push(cite ? { type: 'blockquote', attrs: { cite }, content } : { type: 'blockquote', content });
			continue;
		}
		if (kind === 'table') {
			const rows: string[] = [];
			while (i < lines.length && lineKind(lines[i]) === 'table') rows.push(lines[i++]);
			out.push(table(rows, ctx));
			continue;
		}
		// paragraph: runs until a blank line or the start of another kind of block
		const body: string[] = [];
		while (i < lines.length && (body.length === 0 || lineKind(lines[i]) === 'p')) body.push(lines[i++]);
		const { align, text } = alignOf(joinLines(body));
		out.push(para(text, align, ctx));
	}
	return out;
}

/** Join a paragraph's lines: a line ending in a backslash or two spaces is a hard break (\n), any other is a space. */
function joinLines(lines: string[]): string {
	let s = '';
	lines.forEach((raw, k) => {
		let l = raw.replace(/^\s+/, '');
		let hard = false;
		if (k < lines.length - 1) {
			const bs = /\\+$/.exec(l)?.[0].length ?? 0;
			if (bs % 2 === 1) (hard = true), (l = l.slice(0, -1));
			else if (/ {2,}$/.test(l)) hard = true;
		}
		s += l.trimEnd() + (k < lines.length - 1 ? (hard ? '\n' : ' ') : '');
	});
	return s;
}

function parseList(lines: string[], start: number, kind: 'ul' | 'ol' | 'task', ctx: Ctx): { node: BlockNode; next: number } {
	const base = indentOf(lines[start]);
	const items: { text: string; checked: boolean; lines: string[] }[] = [];
	let first = 1;
	let i = start;
	while (i < lines.length) {
		const l = lines[i];
		const m = LIST.exec(l);
		if (!m || lineKind(l) !== kind || Math.abs(indentOf(l) - base) > 1) break;
		if (!items.length && kind === 'ol') first = parseInt(m[2], 10);
		let text = m[3];
		let checked = false;
		if (kind === 'task') {
			checked = /^\[[xX]\]/.test(text);
			text = text.replace(/^\[[ xX]\]\s?/, '');
		}
		const contentIndent = m[1].length + m[2].length + 1;
		const own: string[] = [text];
		i++;
		while (i < lines.length) {
			const next = lines[i];
			if (!next.trim()) {
				// a blank line stays in the item only if the item goes on after it
				let k = i + 1;
				while (k < lines.length && !lines[k].trim()) k++;
				if (k < lines.length && indentOf(lines[k]) >= base + 2) {
					for (; i < k; i++) own.push('');
					continue;
				}
				break;
			}
			if (indentOf(next) < base + 2) break;
			own.push(next.slice(Math.min(indentOf(next), contentIndent)));
			i++;
		}
		items.push({ text, checked, lines: own });
		// a blank line between items keeps the list going
		let k = i;
		while (k < lines.length && !lines[k].trim()) k++;
		if (k > i && k < lines.length && lineKind(lines[k]) === kind && Math.abs(indentOf(lines[k]) - base) <= 1) i = k;
	}
	const deeper = { ...ctx, depth: ctx.depth + 1 };
	const content = (it: (typeof items)[number]) => (ctx.depth < MAX_DEPTH ? parseBlocks(it.lines, deeper) : [para(it.lines.join(' ').trim(), null, ctx)]);
	let node: BlockNode;
	if (kind === 'task') node = { type: 'taskList', content: items.map((it): TaskItemNode => ({ type: 'taskItem', attrs: { checked: it.checked }, content: content(it) })) };
	else if (kind === 'ol') {
		const li = items.map((it): ListItemNode => ({ type: 'listItem', content: content(it) }));
		node = first !== 1 && first > 0 ? { type: 'orderedList', attrs: { start: Math.min(first, 9999) }, content: li } : { type: 'orderedList', content: li };
	} else node = { type: 'bulletList', content: items.map((it): ListItemNode => ({ type: 'listItem', content: content(it) })) };
	return { node, next: i };
}

function container(kind: string, arg: string, inner: string[], ctx: Ctx): BlockNode {
	if (kind === 'columns') {
		const cols: ColumnNode[] = [];
		let cur: string[] = [];
		let level = 0;
		for (const l of inner) {
			if (OPEN.test(l)) level++;
			else if (CLOSE.test(l)) level--;
			if (level === 0 && /^\s*\+\+\+\s*$/.test(l)) {
				cols.push({ type: 'column', content: parseBlocks(cur, ctx) });
				cur = [];
			} else cur.push(l);
		}
		cols.push({ type: 'column', content: parseBlocks(cur, ctx) });
		return { type: 'columns', content: cols.slice(0, 4) };
	}
	const content = parseBlocks(inner, ctx);
	if (kind === 'callout' || kind === 'aside') {
		const [first, ...rest] = arg.split(/\s+/);
		const toned = CALLOUT_TONES.includes(first as CalloutTone);
		const tone = toned ? (first as CalloutTone) : 'note';
		const title = (toned ? rest.join(' ') : arg).trim().slice(0, 200);
		return { type: 'callout', attrs: title ? { tone, title } : { tone }, content };
	}
	if (kind === 'spoiler') return { type: 'spoiler', attrs: { label: arg.slice(0, 200) || 'Spoiler' }, content };
	if (kind === 'secret') return { type: 'secret', content };
	if (kind === 'infobox') return { type: 'infobox', attrs: infoboxAttrs(arg), content };
	const open = /\s*\{open\}$/.test(arg);
	return { type: 'details', attrs: { summary: arg.replace(/\s*\{open\}$/, '').slice(0, 200) || 'More', open }, content };
}

const INFOBOX_FLAG = /\s*\{(left|right|full|foldable|folded)\}$/;

/** `Title {left} {folded}`: the title, then any of its options. */
export function infoboxAttrs(arg: string): InfoboxAttrs {
	let title = arg.trim();
	const flags = new Set<string>();
	for (let m = INFOBOX_FLAG.exec(title); m; m = INFOBOX_FLAG.exec(title)) {
		flags.add(m[1]);
		title = title.slice(0, m.index);
	}
	const attrs: InfoboxAttrs = { title: title.trim().slice(0, 200) };
	if (flags.has('left')) attrs.side = 'left';
	else if (flags.has('full')) attrs.side = 'full';
	if (flags.has('folded')) attrs.fold = 'closed';
	else if (flags.has('foldable')) attrs.fold = 'open';
	return attrs;
}

/** The reverse of infoboxAttrs: the infobox's first line. */
export const infoboxHead = (a: InfoboxAttrs): string =>
	[':::infobox', oneLine(a.title), a.side ? `{${a.side}}` : '', a.fold === 'closed' ? '{folded}' : a.fold === 'open' ? '{foldable}' : ''].filter(Boolean).join(' ');

/** {center} (or left, right, justify) at the start of a paragraph or heading; also accepted at the end. */
function alignOf(text: string): { align: TextAlign | null; text: string } {
	const m = /^\{(left|center|right|justify)\}\s*/.exec(text);
	if (m) return { align: m[1] as TextAlign, text: text.slice(m[0].length) };
	const end = /\s+\{(left|center|right|justify)\}$/.exec(text);
	return end && !/\\$/.test(text.slice(0, end.index)) ? { align: end[1] as TextAlign, text: text.slice(0, end.index) } : { align: null, text };
}

function para(text: string, align: TextAlign | null, ctx: Ctx): ParagraphNode {
	return align ? { type: 'paragraph', attrs: { textAlign: align }, content: inline(text, ctx) } : { type: 'paragraph', content: inline(text, ctx) };
}

/** Split a table row on pipes that aren't escaped or inside `code`. */
function cells(row: string): string[] {
	const s = row.trim().slice(1, -1);
	const out: string[] = [];
	let cur = '';
	let code = false;
	for (let i = 0; i < s.length; i++) {
		const c = s[i];
		if (c === '\\' && i + 1 < s.length) {
			cur += c + s[++i];
			continue;
		}
		if (c === '`') code = !code;
		if (!code && s.startsWith('[[', i)) {
			const k = s.indexOf(']]', i);
			if (k > 0 && !s.slice(i, k).includes('\n')) {
				cur += s.slice(i, k + 2);
				i = k + 1;
				continue;
			}
		}
		if (c === '|' && !code) {
			out.push(cur.trim());
			cur = '';
		} else cur += c;
	}
	out.push(cur.trim());
	return out;
}

function table(lines: string[], ctx: Ctx): BlockNode {
	const rows: TableRowNode[] = [];
	for (const l of lines) {
		const cs = cells(l);
		if (cs.every((c) => /^:?-{2,}:?$/.test(c))) {
			if (rows.length) rows[rows.length - 1].content.forEach((c) => (c.type = 'tableHeader'));
			continue;
		}
		rows.push({ type: 'tableRow', content: cs.slice(0, 12).map((c) => ({ type: 'tableCell', content: [para(c, null, { ...ctx, inCell: true })] })) });
	}
	return { type: 'table', content: rows.slice(0, 200) };
}

// ----- inline -----

const PUNCT = /[!-/:-@[-`{-~ ]/;
const WORD = /[\p{L}\p{N}]/u;
type Delim = { d: string; marks: MarkType[] };
const DELIMS: Delim[] = [
	{ d: '***', marks: ['bold', 'italic'] },
	{ d: '**', marks: ['bold'] },
	{ d: '~~', marks: ['strike'] },
	{ d: '++', marks: ['underline'] },
	{ d: '==', marks: ['highlight'] },
	{ d: '*', marks: ['italic'] },
	{ d: '_', marks: ['italic'] },
	{ d: '^', marks: ['superscript'] },
	{ d: '~', marks: ['subscript'] }
];
const REF = /^\[\[([a-z0-9-]{1,80})(?:\|([^\]\n]{1,200}))?\]\]/;
const NOTE = /^\[\^([^\]\s]{1,40})\]/;

function inline(src: string, ctx: Ctx): InlineNode[] {
	const out: InlineNode[] = [];
	new InlineParser(src, ctx).run(0, src.length, [], out, 0);
	return canonInline(out);
}

class InlineParser {
	private memo = new Map<string, number>();
	constructor(
		private s: string,
		private ctx: Ctx
	) {}

	private ws(i: number) {
		return i < 0 || i >= this.s.length || /\s/.test(this.s[i]);
	}

	/** Length of the code span starting at i, or 0. */
	private codeSpan(i: number, to: number): number {
		const run = /^`+/.exec(this.s.slice(i, to))![0];
		let j = i + run.length;
		while (j < to) {
			const k = this.s.indexOf(run, j);
			if (k < 0 || k + run.length > to) return 0;
			if (this.s[k + run.length] !== '`' && this.s[k - 1] !== '`') return k + run.length - i;
			j = k + 1;
			while (this.s[j] === '`') j++;
		}
		return 0;
	}

	private canOpen(dl: Delim, i: number, to: number): boolean {
		const s = this.s;
		if (!s.startsWith(dl.d, i) || i + dl.d.length >= to || this.ws(i + dl.d.length)) return false;
		if (dl.d === '_' && i > 0 && WORD.test(s[i - 1])) return false;
		return true;
	}

	private canClose(dl: Delim, j: number, from: number): boolean {
		const s = this.s;
		if (!s.startsWith(dl.d, j) || j <= from || this.ws(j - 1)) return false;
		if (dl.d === '_' && j + 1 < s.length && WORD.test(s[j + 1])) return false;
		return true;
	}

	/** Where the delimiter opened just before `from` closes, skipping complete nested spans. */
	private findClose(dl: Delim, from: number, to: number, depth: number): number {
		const key = `${dl.d}:${from}`;
		const hit = this.memo.get(key);
		if (hit !== undefined) return hit < to ? hit : -1;
		const s = this.s;
		const tight = dl.d === '^' || dl.d === '~';
		let found = -1;
		for (let j = from; j < s.length; j++) {
			const c = s[j];
			if (c === '\\') {
				j++;
				continue;
			}
			if (tight && /\s/.test(c)) break;
			if (this.canClose(dl, j, from)) {
				found = j;
				break;
			}
			if (c === '`') {
				const n = this.codeSpan(j, s.length);
				if (n) j += n - 1;
				continue;
			}
			if (c === '[') {
				const r = REF.exec(s.slice(j, j + 300));
				if (r) j += r[0].length - 1;
				continue;
			}
			if (depth < 12) {
				const nested = DELIMS.find((o) => this.canOpen(o, j, s.length));
				if (nested) {
					const k = this.findClose(nested, j + nested.d.length, s.length, depth + 1);
					if (k > 0) j = k + nested.d.length - 1;
				}
			}
		}
		this.memo.set(key, found < 0 ? Infinity : found);
		return found >= 0 && found < to ? found : -1;
	}

	/** Matching ] for a [ at i (links), or -1. */
	private bracket(i: number, to: number): number {
		let level = 0;
		for (let j = i; j < to; j++) {
			const c = this.s[j];
			if (c === '\\') j++;
			else if (c === '`') {
				const n = this.codeSpan(j, to);
				if (n) j += n - 1;
			} else if (c === '[') level++;
			else if (c === ']' && --level === 0) return j;
		}
		return -1;
	}

	run(from: number, to: number, marks: Mark[], out: InlineNode[], depth: number) {
		const s = this.s;
		let buf = '';
		const flush = () => {
			if (buf) out.push(text(buf, marks));
			buf = '';
		};
		let i = from;
		while (i < to) {
			const c = s[i];
			if (c === '\\' && i + 1 < to && PUNCT.test(s[i + 1])) {
				buf += s[i + 1];
				i += 2;
				continue;
			}
			if (c === '<' && this.ctx.inCell) {
				const br = /^<br ?\/?>/i.exec(s.slice(i, to));
				if (br) {
					flush();
					out.push({ type: 'hardBreak' });
					i += br[0].length;
					continue;
				}
			}
			if (c === '\n') {
				flush();
				out.push({ type: 'hardBreak' });
				i++;
				continue;
			}
			if (c === '`') {
				const n = this.codeSpan(i, to);
				const run = /^`+/.exec(s.slice(i, to))![0].length;
				if (n) {
					flush();
					let code = s.slice(i + run, i + n - run);
					if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1);
					if (code) out.push(text(code, [...marks, { type: 'code' }]));
					i += n;
				} else {
					buf += s.slice(i, i + run);
					i += run;
				}
				continue;
			}
			if (c === '[') {
				const rest = s.slice(i, Math.min(to, i + 300));
				const r = REF.exec(rest);
				if (r) {
					flush();
					out.push({ type: 'ref', attrs: { entryId: r[1], label: r[2]?.trim() || null } });
					i += r[0].length;
					continue;
				}
				const n = NOTE.exec(rest);
				if (n && !this.ctx.inNote && this.ctx.notes.has(n[1])) {
					flush();
					out.push({ type: 'footnote', content: inline(this.ctx.notes.get(n[1])!, { ...this.ctx, inNote: true, inCell: false }) });
					i += n[0].length;
					continue;
				}
				const close = this.bracket(i, to);
				if (close > i && s[close + 1] === '(') {
					const m = /^\(\s*([^\s()]+)(?:\s+"[^"]*")?\s*\)/.exec(s.slice(close + 1, to));
					const href = m ? safeHref(m[1]) : null;
					if (m && href && close > i + 1) {
						flush();
						if (depth < 12) this.run(i + 1, close, [...marks.filter((k) => k.type !== 'link'), { type: 'link', attrs: { href } }], out, depth + 1);
						i = close + 1 + m[0].length;
						continue;
					}
				}
				buf += c;
				i++;
				continue;
			}
			const dl = depth < 12 ? DELIMS.find((o) => this.canOpen(o, i, to)) : undefined;
			if (dl) {
				const k = this.findClose(dl, i + dl.d.length, to, 0);
				const inner = s.slice(i + dl.d.length, k);
				if (k > 0 && !((dl.d === '^' || dl.d === '~') && /\s/.test(inner.replace(/\\ /g, '')))) {
					flush();
					this.run(i + dl.d.length, k, [...marks, ...dl.marks.map((type) => ({ type }))], out, depth + 1);
					i = k + dl.d.length;
					continue;
				}
				// not closed: the first character is literal, the rest may still open something
				buf += c;
				i++;
				continue;
			}
			buf += c;
			i++;
		}
		flush();
	}
}

function sameMark(a: Mark, b: Mark) {
	return a.type === b.type && (a.attrs?.href ?? null) === (b.attrs?.href ?? null);
}

/** Marks in a fixed order, each once (one link at most). */
function canonMarks(marks: Mark[] | undefined): Mark[] {
	const out: Mark[] = [];
	for (const t of MARK_ORDER) {
		const m = marks?.find((x) => x.type === t);
		if (m) out.push(t === 'link' ? { type: 'link', attrs: { href: m.attrs!.href } } : { type: t });
	}
	return out;
}

function text(t: string, marks: Mark[]): InlineNode {
	const ms = canonMarks(marks);
	return ms.length ? { type: 'text', text: t, marks: ms } : { type: 'text', text: t };
}

/** Merge neighbouring text runs that carry the same marks; drop empty ones. */
function canonInline(nodes: InlineNode[]): InlineNode[] {
	const out: InlineNode[] = [];
	for (const n of nodes) {
		if (n.type === 'text') {
			if (!n.text) continue;
			const prev = out[out.length - 1];
			const pm = prev?.type === 'text' ? (prev.marks ?? []) : null;
			const nm = n.marks ?? [];
			if (prev?.type === 'text' && pm!.length === nm.length && pm!.every((m, k) => sameMark(m, nm[k]))) {
				prev.text += n.text;
				continue;
			}
			out.push({ ...n });
		} else out.push(n);
	}
	return out;
}

// ---------- document → Markdown ----------

interface Ser {
	notes: string[];
}

export function toMarkdown(d: DocNode | null | undefined): string {
	if (!d) return '';
	const ser: Ser = { notes: [] };
	const body = blocksToMd(d.content ?? [], ser);
	const notes = ser.notes.map((n, i) => `[^${i + 1}]: ${n}`).join('\n');
	return notes ? (body ? `${body}\n\n${notes}` : notes) : body;
}

/** @deprecated older name for toMarkdown */
export const toShorthand = toMarkdown;

function blocksToMd(blocks: BlockNode[], ser: Ser): string {
	return blocks
		.map((b) => blockToMd(b, ser))
		.filter((s) => s !== '')
		.join('\n\n');
}

const indent = (s: string, n: number) =>
	s
		.split('\n')
		.map((l) => (l ? ' '.repeat(n) + l : l))
		.join('\n');

/** Escape what would otherwise start a block at the beginning of a line. */
function escapeLineStart(line: string): string {
	if (/^(#|>|[-+*](\s|$)|\||:::|!\[|`{3}|~{3}|\{(left|center|right|justify)\}|\+\+\+\s*$|[-_*]{3,}\s*$)/.test(line)) return '\\' + line;
	return line.replace(/^(\d{1,9})([.)])(\s|$)/, '$1\\$2$3');
}

function paraToMd(content: InlineNode[], ser: Ser, align?: TextAlign): string {
	const s = inlineToMd(content, ser, false);
	const lines = s.split('\n').map(escapeLineStart);
	const last = lines.length - 1;
	lines[last] = lines[last].replace(/(\s)\{(left|center|right|justify)\}$/, '$1\\{$2}');
	if (align) lines[0] = `{${align}} ${lines[0]}`;
	return lines.join('\n');
}

function itemToMd(marker: string, content: BlockNode[], ser: Ser): string {
	const w = marker.length;
	if (!content.length) return marker.trimEnd();
	const parts: string[] = [];
	content.forEach((b, k) => {
		const md = blockToMd(b, ser);
		if (k === 0) {
			parts.push(b.type === 'paragraph' ? marker + indent(md, w).slice(w) : marker.trimEnd() + '\n' + indent(md, w));
			return;
		}
		const sep = b.type === 'bulletList' || b.type === 'orderedList' || b.type === 'taskList' ? '\n' : '\n\n';
		parts.push(sep + indent(md, w));
	});
	return parts.join('');
}

function blockToMd(b: BlockNode, ser: Ser): string {
	switch (b.type) {
		case 'paragraph':
			return paraToMd(b.content, ser, b.attrs?.textAlign);
		case 'heading': {
			const t = inlineToMd(b.content, ser, false).replace(/\n/g, ' ');
			const safe = t.replace(/(\s)\{(left|center|right|justify)\}$/, '$1\\{$2}');
			return `${'#'.repeat(b.attrs.level)} ${b.attrs.textAlign ? `{${b.attrs.textAlign}} ` : /^\{(left|center|right|justify)\}/.test(t) ? '\\' : ''}${safe}`.trimEnd();
		}
		case 'bulletList':
			return b.content.map((li) => itemToMd('- ', li.content, ser)).join('\n');
		case 'taskList':
			return b.content.map((li) => itemToMd(`- [${li.attrs.checked ? 'x' : ' '}] `, li.content, ser)).join('\n');
		case 'orderedList': {
			const start = b.attrs?.start ?? 1;
			return b.content.map((li, i) => itemToMd(`${start + i}. `, li.content, ser)).join('\n');
		}
		case 'blockquote': {
			let inner = blocksToMd(b.content, ser);
			if (!b.attrs?.cite) inner = inner.replace(/^(—|--)/m, (m) => '\\' + m);
			return (
				(inner || ' ')
					.split('\n')
					.map((l) => `> ${l}`.trimEnd())
					.join('\n') + (b.attrs?.cite ? `\n> — ${b.attrs.cite}` : '')
			);
		}
		case 'codeBlock': {
			const t = b.content.map((c) => c.text).join('');
			const longest = Math.max(2, ...(t.match(/`{3,}/g) ?? []).map((r) => r.length));
			const fence = '`'.repeat(longest + 1);
			return `${fence}${b.attrs?.language ?? ''}\n${t}\n${fence}`;
		}
		case 'image':
		case 'media':
			return imageToMarkdown(b.attrs);
		case 'table': {
			const lines: string[] = [];
			for (const r of b.content) {
				if (!r.content.length) continue;
				lines.push(`| ${r.content.map((c) => c.content.map((p) => inlineToMd(p.content, ser, true)).join(' ') || ' ').join(' | ')} |`.replace(/\s+\|$/, ' |'));
				if (r.content.every((c) => c.type === 'tableHeader')) lines.push(`| ${r.content.map(() => '---').join(' | ')} |`);
			}
			return lines.join('\n');
		}
		case 'callout':
			return `:::callout ${b.attrs.tone}${b.attrs.title ? ` ${oneLine(b.attrs.title)}` : ''}\n${blocksToMd(b.content, ser)}\n:::`;
		case 'spoiler':
			return `:::spoiler ${oneLine(b.attrs.label)}\n${blocksToMd(b.content, ser)}\n:::`;
		case 'secret':
			return `:::secret\n${blocksToMd(b.content, ser)}\n:::`;
		case 'details':
			return `:::details ${oneLine(b.attrs.summary)}${b.attrs.open ? ' {open}' : ''}\n${blocksToMd(b.content, ser)}\n:::`;
		case 'infobox':
			return `${infoboxHead(b.attrs)}\n${blocksToMd(b.content, ser)}\n:::`;
		case 'horizontalRule':
			return '---';
		case 'embed':
			return `![[${b.attrs.entryId}]]`;
		case 'toc':
			return '[TOC]';
		case 'columns':
			return `:::columns\n${b.content.map((c) => blocksToMd(c.content, ser)).join('\n+++\n')}\n:::`;
	}
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

function escapeText(t: string, table: boolean): string {
	let out = '';
	for (let i = 0; i < t.length; i++) {
		const c = t[i];
		const prev = t[i - 1] ?? '';
		const next = t[i + 1] ?? '';
		if (c === '\n') out += ' ';
		else if ('\\*`~^['.includes(c)) out += '\\' + c;
		else if (c === '_' && !(WORD.test(prev) && WORD.test(next))) out += '\\_';
		else if ((c === '=' || c === '+') && (prev === c || next === c)) out += '\\' + c;
		else if (c === '|' && table) out += '\\|';
		else if (c === '<' && table && /^<br ?\/?>/i.test(t.slice(i, i + 6))) out += '\\<';
		else out += c;
	}
	return out;
}

const DELIM_OF: Record<Exclude<MarkType, 'link' | 'code'>, string> = {
	bold: '**',
	italic: '*',
	underline: '++',
	strike: '~~',
	highlight: '==',
	superscript: '^',
	subscript: '~'
};

function codeSpan(t: string): string {
	const longest = Math.max(0, ...(t.match(/`+/g) ?? []).map((r) => r.length));
	const fence = '`'.repeat(longest + 1);
	const pad = t.startsWith('`') || t.endsWith('`') || (t.startsWith(' ') && t.endsWith(' ') && t.trim()) ? ' ' : '';
	return fence + pad + t + pad + fence;
}

function inlineToMd(nodes: InlineNode[], ser: Ser, table: boolean): string {
	let out = '';
	const stack: Mark[] = [];
	const closeTo = (keep: number) => {
		while (stack.length > keep) {
			const m = stack.pop()!;
			out += m.type === 'link' ? `](${m.attrs!.href.replace(/[()\s]/g, encodeURIComponent)})` : DELIM_OF[m.type as keyof typeof DELIM_OF];
		}
	};
	const open = (m: Mark) => {
		stack.push(m);
		out += m.type === 'link' ? '[' : DELIM_OF[m.type as keyof typeof DELIM_OF];
	};
	for (const n of splitEdges(nodes)) {
		if (n.type !== 'text') {
			closeTo(0);
			if (n.type === 'hardBreak') out += table ? '<br>' : '\\\n';
			else if (n.type === 'ref') {
				const label = n.attrs.label?.replace(/[\]|\n]/g, ' ').trim();
				out += n.attrs.entryId ? `[[${n.attrs.entryId}${label ? `|${label}` : ''}]]` : escapeText(n.attrs.label ?? '', table);
			} else {
				ser.notes.push(inlineToMd(n.content.flatMap((c): InlineNode[] => (c.type === 'footnote' ? [] : c.type === 'hardBreak' ? [{ type: 'text', text: ' ' }] : [c])), ser, true).replace(/\n/g, ' '));
				out += `[^${ser.notes.length}]`;
			}
			continue;
		}
		const all = canonMarks(n.marks);
		const code = all.some((m) => m.type === 'code');
		const want = all.filter((m) => m.type !== 'code');
		let keep = 0;
		while (keep < stack.length && keep < want.length && sameMark(stack[keep], want[keep])) keep++;
		closeTo(keep);
		want.slice(keep).forEach(open);
		const tight = want.some((m) => m.type === 'superscript' || m.type === 'subscript');
		if (code) out += codeSpan(n.text.replace(/\n/g, ' '));
		else {
			let e = escapeText(n.text, table);
			if (tight) e = e.replace(/ /g, '\\ ');
			out += e;
		}
	}
	closeTo(0);
	return out;
}

/**
 * Whitespace can't sit just inside an opening or closing Markdown delimiter, so
 * where a style starts or ends on a space, the space moves outside it (keeping
 * whatever styles continue across it).
 */
function splitEdges(nodes: InlineNode[]): InlineNode[] {
	const out: InlineNode[] = [];
	const marksOf = (n: InlineNode | undefined): Mark[] => (n?.type === 'text' ? canonMarks(n.marks) : []);
	const common = (a: Mark[], b: Mark[]) => a.filter((m) => b.some((x) => sameMark(x, m)));
	nodes.forEach((n, k) => {
		if (n.type !== 'text' || !n.marks?.length || n.marks.some((m) => m.type === 'code')) {
			out.push(n);
			return;
		}
		const marks = canonMarks(n.marks);
		const prev = marksOf(out[out.length - 1]);
		const next = marksOf(nodes[k + 1]);
		let [, lead, body, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.text)!;
		if (!body) {
			out.push(text(n.text, common(marks, common(prev, next))));
			return;
		}
		if (lead && common(marks, prev).length < marks.length) out.push(text(lead, common(marks, prev)));
		else (body = lead + body), (lead = '');
		const closeAfter = common(marks, next).length < marks.length;
		out.push(text(closeAfter ? body : body + trail, marks));
		if (closeAfter && trail) out.push(text(trail, common(marks, next)));
	});
	return out;
}

// ---------- validation of stored / submitted documents ----------

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Coerce any JSON into a valid document: unknown nodes and attributes are dropped. */
export function normalizeDoc(input: unknown): DocNode {
	const d = input as { type?: unknown; content?: unknown } | null;
	if (!d || d.type !== 'doc' || !Array.isArray(d.content)) return { type: 'doc', content: [] };
	return { type: 'doc', content: normBlocks(d.content, 0) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normInline(v: unknown, inNote = false): InlineNode[] {
	if (!Array.isArray(v)) return [];
	const out: InlineNode[] = [];
	for (const n of v.slice(0, 2000)) {
		if (n?.type === 'text' && typeof n.text === 'string') {
			const marks: Mark[] = Array.isArray(n.marks)
				? // eslint-disable-next-line @typescript-eslint/no-explicit-any
					n.marks.flatMap((m: any): Mark[] => {
						if (!MARK_ORDER.includes(m?.type)) return [];
						if (m.type !== 'link') return [{ type: m.type }];
						const href = safeHref(m.attrs?.href);
						return href ? [{ type: 'link', attrs: { href } }] : [];
					})
				: [];
			out.push(text(n.text.slice(0, 20000), marks));
		} else if (n?.type === 'ref') {
			const id = typeof n.attrs?.entryId === 'string' && ENTRY_ID.test(n.attrs.entryId) ? n.attrs.entryId : null;
			const label = typeof n.attrs?.label === 'string' ? n.attrs.label.slice(0, 200) : null;
			out.push({ type: 'ref', attrs: { entryId: id, label } });
		} else if (n?.type === 'hardBreak') out.push({ type: 'hardBreak' });
		else if (n?.type === 'footnote' && !inNote) out.push({ type: 'footnote', content: normInline(n.content, true) });
	}
	return canonInline(out);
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
				const level = [2, 3, 4].includes(n.attrs?.level) ? n.attrs.level : n.attrs?.level === 1 ? 2 : n.attrs?.level > 4 ? 4 : 3;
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
			case 'taskList': {
				const items: TaskItemNode[] = (Array.isArray(n.content) ? n.content : [])
					.filter((li: { type?: string }) => li?.type === 'taskItem')
					.map((li: { attrs?: { checked?: unknown }; content?: unknown }) => ({ type: 'taskItem', attrs: { checked: li.attrs?.checked === true }, content: normBlocks(li.content, depth + 1) }));
				out.push({ type: 'taskList', content: items });
				break;
			}
			case 'blockquote': {
				const cite = str(n.attrs?.cite, 200);
				out.push(cite ? { type: 'blockquote', attrs: { cite }, content: normBlocks(n.content, depth + 1) } : { type: 'blockquote', content: normBlocks(n.content, depth + 1) });
				break;
			}
			case 'codeBlock': {
				const t = (Array.isArray(n.content) ? n.content : [])
					.map((c: { text?: unknown }) => (typeof c?.text === 'string' ? c.text : ''))
					.join('')
					.slice(0, 20000);
				const language = typeof n.attrs?.language === 'string' && /^[\w+#.-]{1,30}$/.test(n.attrs.language) ? n.attrs.language : null;
				out.push({ type: 'codeBlock', ...(language ? { attrs: { language } } : {}), content: t ? [{ type: 'text', text: t }] : [] });
				break;
			}
			case 'image':
			case 'media': {
				const src = str(n.attrs?.src, 100);
				if (n.type === 'image' ? !IMAGE_NAME.test(src) : !mediaKind(src)) break;
				const align = ['wide', 'left', 'right'].includes(n.attrs?.align) ? n.attrs.align : undefined;
				const caption = str(n.attrs?.caption, 300);
				out.push({ type: n.type, attrs: { src, alt: str(n.attrs?.alt, 300), ...(caption ? { caption } : {}), ...(align ? { align } : {}) } });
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
			case 'secret':
				out.push({ type: 'secret', content: normBlocks(n.content, depth + 1) });
				break;
			case 'details':
				out.push({ type: 'details', attrs: { summary: str(n.attrs?.summary, 200) || 'More', open: n.attrs?.open === true }, content: normBlocks(n.content, depth + 1) });
				break;
			case 'infobox':
				out.push({
					type: 'infobox',
					attrs: {
						title: infoboxAttrs(oneLine(str(n.attrs?.title, 200))).title,
						...(n.attrs?.side === 'left' || n.attrs?.side === 'full' ? { side: n.attrs.side } : {}),
						...(n.attrs?.fold === 'open' || n.attrs?.fold === 'closed' ? { fold: n.attrs.fold } : {})
					},
					content: normBlocks(n.content, depth + 1)
				});
				break;
			case 'horizontalRule':
				out.push({ type: 'horizontalRule' });
				break;
			case 'embed':
				if (typeof n.attrs?.entryId === 'string' && /^[a-z0-9-]{1,80}$/.test(n.attrs.entryId)) out.push({ type: 'embed', attrs: { entryId: n.attrs.entryId } });
				break;
			case 'toc':
				out.push({ type: 'toc' });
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

/** The blocks nested directly inside a block (list items, cells and columns flattened). */
function childBlocks(b: BlockNode): BlockNode[] {
	switch (b.type) {
		case 'bulletList':
		case 'orderedList':
		case 'taskList':
			return b.content.flatMap((li) => li.content);
		case 'table':
			return b.content.flatMap((r) => r.content.flatMap((c) => c.content));
		case 'columns':
			return b.content.flatMap((c) => c.content);
		case 'blockquote':
		case 'callout':
		case 'spoiler':
		case 'details':
		case 'infobox':
		case 'secret':
			return b.content;
		default:
			return [];
	}
}

/**
 * Every inline run in a document, depth first, footnote text included. GM-only
 * secrets are skipped unless `secrets` is true, so nothing derived from them
 * (links, mentions, summaries) can reach a player.
 */
export function* inlineNodes(d: DocNode, secrets = false): Generator<InlineNode> {
	const inl = function* (nodes: InlineNode[]): Generator<InlineNode> {
		for (const n of nodes) {
			yield n;
			if (n.type === 'footnote') yield* inl(n.content);
		}
	};
	const walk = function* (blocks: BlockNode[]): Generator<InlineNode> {
		for (const b of blocks) {
			if (b.type === 'secret' && !secrets) continue;
			if (b.type === 'paragraph' || b.type === 'heading') yield* inl(b.content);
			else yield* walk(childBlocks(b));
		}
	};
	yield* walk(d.content ?? []);
}

/** Ids referenced anywhere in a document (outside GM secrets unless `secrets`). */
export function refIds(d: DocNode, secrets = false): string[] {
	const ids: string[] = [];
	for (const n of inlineNodes(d, secrets)) if (n.type === 'ref' && n.attrs.entryId) ids.push(n.attrs.entryId);
	return [...ids, ...embedIds(d, secrets)];
}

/** Pages embedded with `![[id]]` (outside GM secrets unless `secrets`). */
export function embedIds(d: DocNode, secrets = false): string[] {
	const ids: string[] = [];
	const walk = (blocks: BlockNode[]) => {
		for (const b of blocks) {
			if (b.type === 'secret' && !secrets) continue;
			if (b.type === 'embed') ids.push(b.attrs.entryId);
			else walk(childBlocks(b));
		}
	};
	walk(d.content ?? []);
	return ids;
}

/** Plain text, with references shown by label or a resolver. Spoilers and secrets are left out. */
export function plainText(d: DocNode, resolve: (id: string) => string | null = () => null): string {
	const inl = (nodes: InlineNode[]): string =>
		nodes
			.map((n) =>
				n.type === 'text' ? n.text : n.type === 'hardBreak' ? '\n' : n.type === 'footnote' ? '' : (n.attrs.label ?? (n.attrs.entryId ? resolve(n.attrs.entryId) : null) ?? 'Unknown')
			)
			.join('');
	const block = (b: BlockNode): string => {
		switch (b.type) {
			case 'paragraph':
			case 'heading':
				return inl(b.content);
			case 'bulletList':
			case 'orderedList':
			case 'taskList':
				return b.content.map((li) => li.content.map(block).join(' ')).join('\n');
			case 'table':
				return b.content.map((r) => r.content.map((c) => c.content.map(block).join(' ')).join('\t')).join('\n');
			case 'columns':
				return b.content.map((c) => c.content.map(block).join('\n\n')).join('\n\n');
			case 'blockquote':
			case 'callout':
			case 'details':
			case 'infobox':
				return b.content.map(block).join('\n\n');
			case 'codeBlock':
				return b.content.map((c) => c.text).join('');
			case 'spoiler':
			case 'secret':
				return ''; // never leak spoilers or GM secrets into summaries or search
			case 'image':
			case 'media':
				return b.attrs.caption ?? '';
			case 'horizontalRule':
			case 'embed':
			case 'toc':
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

/** Apply `fn` to every inline list in the document, in place (footnotes and secrets included). */
function mapInline(blocks: BlockNode[], fn: (nodes: InlineNode[]) => InlineNode[]): void {
	const inl = (nodes: InlineNode[]) =>
		fn(nodes).map((n) => {
			if (n.type === 'footnote') n.content = inl(n.content);
			return n;
		});
	for (const b of blocks) {
		if (b.type === 'paragraph' || b.type === 'heading') b.content = inl(b.content);
		else mapInline(childBlocks(b), fn);
	}
}

/** The block lists inside a block, so they can be edited in place. */
function childBlocksMut(b: BlockNode): BlockNode[][] {
	switch (b.type) {
		case 'bulletList':
		case 'orderedList':
		case 'taskList':
			return b.content.map((li) => li.content);
		case 'columns':
			return b.content.map((c) => c.content);
		case 'blockquote':
		case 'callout':
		case 'spoiler':
		case 'details':
		case 'infobox':
		case 'secret':
			return [b.content];
		default:
			return [];
	}
}

/** Parse Markdown and keep only references `allowed` accepts; the rest become plain text (their label). */
export function docFromShorthand(src: string, allowed: (id: string) => boolean): DocNode {
	if (!src.trim()) return { type: 'doc', content: [] };
	const d = normalizeDoc(doc(src));
	const dropEmbeds = (list: BlockNode[]) => {
		for (let i = list.length - 1; i >= 0; i--) {
			const b = list[i];
			if (b.type === 'embed' && !allowed(b.attrs.entryId)) list.splice(i, 1);
			else if (b.type !== 'table') for (const c of childBlocksMut(b)) dropEmbeds(c);
		}
	};
	dropEmbeds(d.content);
	mapInline(d.content, (nodes) =>
		canonInline(nodes.map((n) => (n.type === 'ref' && n.attrs.entryId && !allowed(n.attrs.entryId) ? { type: 'text', text: n.attrs.label ?? '' } : n)))
	);
	return d;
}

export const docFromMarkdown = docFromShorthand;
