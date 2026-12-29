import { infoboxAttrs, infoboxHead } from './richtext';
import type { InfoboxAttrs } from './types';

// The infobox form. An infobox lives in an entry's text as a `:::infobox`
// block (see #lib/richtext); the form edits that block as a list of parts and
// writes it back, so the text stays the only copy. Anything the form has no
// field for is kept word for word as a `raw` part.

export type InfoboxItem =
	/** `| Label | Value |`, with up to four cells; a line break in a cell is <br> */
	| { type: 'row'; cells: string[] }
	/** a line across the box, centred: a note or a link */
	| { type: 'line'; text: string }
	/** a heading the parts below belong to; without a title it only ends the section above */
	| { type: 'section'; title: string; fold: 'none' | 'open' | 'closed' }
	/** a shaded line across the box */
	| { type: 'band'; text: string }
	| { type: 'image'; src: string; alt: string; caption: string }
	| { type: 'raw'; text: string };

export interface Infobox extends InfoboxAttrs {
	items: InfoboxItem[];
}

export const MAX_CELLS = 4;

const OPEN = /^\s*:::(callout|aside|spoiler|details|columns|secret|infobox)(?![\w-])\s*(.*)$/;
const CLOSE = /^\s*:::\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const IMAGE = /^\s*!\[([^\]]*)\]\(([a-f0-9]{16,64}\.(?:png|jpe?g|webp|gif))(?:\s+"([^"]*)")?\)(?:\{(?:center|wide|left|right)\})?\s*$/;
const HEADING = /^\s*(#{1,6})\s+(.*?)\s*$/;
const ROW = /^\s*\|.*\|\s*$/;
const RULE = /^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/;
/** the start of any block the form has no field for */
const OTHER = /^\s*(#|>|[-*](\s|$)|\d{1,9}[.)](\s|$)|!\[|!\(\(|\[toc\]\s*$|([-*_]\s*){3,}$|:::)/i;

/** The index of the line that closes the container opened on line `i` (or the last line). */
function closing(lines: string[], i: number): number {
	let level = 1;
	let fence: string | null = null;
	for (let j = i + 1; j < lines.length; j++) {
		const f = FENCE.exec(lines[j]);
		if (fence) {
			if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
		} else if (f) fence = f[1];
		else if (OPEN.test(lines[j])) level++;
		else if (CLOSE.test(lines[j]) && --level === 0) return j;
	}
	return lines.length - 1;
}

/** Where each infobox is in the text, as character offsets. */
export function findInfoboxes(text: string): { from: number; to: number }[] {
	const lines = text.split('\n');
	const at: number[] = [];
	let n = 0;
	for (const l of lines) {
		at.push(n);
		n += l.length + 1;
	}
	const out: { from: number; to: number }[] = [];
	let fence: string | null = null;
	for (let i = 0; i < lines.length; i++) {
		const f = FENCE.exec(lines[i]);
		if (fence) {
			if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
			continue;
		}
		if (f) {
			fence = f[1];
			continue;
		}
		if (OPEN.exec(lines[i])?.[1] !== 'infobox') continue;
		const j = closing(lines, i);
		out.push({ from: at[i], to: at[j] + lines[j].length });
		i = j;
	}
	return out;
}

/** The cells of a table row: split on pipes that aren't escaped, in `code` or inside an entry link. */
function split(row: string): string[] {
	const s = row.trim().slice(1, -1);
	const out: string[] = [];
	let cur = '';
	for (let i = 0; i < s.length; i++) {
		const atom = /^(?:\\.|`[^`]*`|\[\[[^\]\n]*\]\]|\(\((?:(?!\)\)).)*\)\))/.exec(s.slice(i))?.[0];
		if (atom) {
			cur += atom;
			i += atom.length - 1;
		} else if (s[i] === '|') {
			out.push(cur);
			cur = '';
		} else cur += s[i];
	}
	return [...out, cur].map((c) =>
		c
			.trim()
			.replace(/\s*<br ?\/?>\s*/gi, '\n')
			.replace(/\\\|/g, '|')
	);
}

/** A field's text as a table cell. */
function cell(v: string): string {
	return v
		.trim()
		.replace(/`[^`\n]*`|\[\[[^\]\n]*\]\]|\(\((?:(?!\)\)).)*\)\)|\\[^\n]|\|/g, (m) => (m === '|' ? '\\|' : m))
		.replace(/\s*\n\s*/g, '<br>');
}

function parseItems(lines: string[]): InfoboxItem[] {
	const out: InfoboxItem[] = [];
	const raw = (text: string) => out.push({ type: 'raw', text });
	for (let i = 0; i < lines.length; i++) {
		const l = lines[i];
		if (!l.trim()) continue;
		const fence = FENCE.exec(l);
		if (fence) {
			let j = i + 1;
			while (j < lines.length && !(FENCE.exec(lines[j])?.[1].startsWith(fence[1]) ?? false)) j++;
			raw(lines.slice(i, j + 1).join('\n'));
			i = j;
			continue;
		}
		const open = OPEN.exec(l);
		if (open) {
			const j = closing(lines, i);
			const inner = parseItems(lines.slice(i + 1, CLOSE.test(lines[j]) ? j : j + 1));
			if (open[1] === 'details' && inner.every((x) => x.type !== 'section' && x.type !== 'band')) {
				const opened = /\s*\{open\}$/.test(open[2]);
				out.push({ type: 'section', title: open[2].replace(/\s*\{open\}$/, '').trim() || 'More', fold: opened ? 'open' : 'closed' }, ...inner);
				// what follows a folding section, up to the next heading, is outside it
				const next = lines.slice(j + 1).find((x) => x.trim());
				if (next && !HEADING.test(next) && OPEN.exec(next)?.[1] !== 'details') out.push({ type: 'section', title: '', fold: 'none' });
			} else raw(lines.slice(i, j + 1).join('\n'));
			i = j;
			continue;
		}
		const h = HEADING.exec(l);
		if (h) {
			if (h[1].length >= 4) out.push({ type: 'band', text: h[2] });
			else out.push({ type: 'section', title: h[2], fold: 'none' });
			continue;
		}
		const img = IMAGE.exec(l);
		if (img) {
			out.push({ type: 'image', src: img[2], alt: img[1], caption: img[3] ?? '' });
			continue;
		}
		if (ROW.test(l)) {
			if (RULE.test(l)) {
				// a header row: the form has no field for it, so the mark stays as it is
				raw(l.trim());
				continue;
			}
			const cells = split(l);
			if (cells.length > MAX_CELLS) raw(l.trim());
			else out.push({ type: 'row', cells: cells.length < 2 ? [...cells, ''] : cells });
			continue;
		}
		const body = [l];
		const other = OTHER.test(l);
		while (i + 1 < lines.length && lines[i + 1].trim() && (other ? !OPEN.test(lines[i + 1]) : !OTHER.test(lines[i + 1]) && !ROW.test(lines[i + 1]) && !FENCE.test(lines[i + 1]))) body.push(lines[++i]);
		if (other) raw(body.join('\n'));
		// a line ending in \ breaks there; any other line break is a space
		else out.push({ type: 'line', text: body.map((x, k) => (k === body.length - 1 ? x.trim() : /\\$/.test(x) ? x.trim().slice(0, -1).trimEnd() + '\n' : x.trim() + ' ')).join('') });
	}
	return out;
}

/** Read one `:::infobox` block. */
export function parseInfobox(source: string): Infobox {
	const lines = source.split('\n');
	const closed = lines.length > 1 && CLOSE.test(lines[lines.length - 1]);
	return { ...infoboxAttrs(OPEN.exec(lines[0])?.[2] ?? ''), items: parseItems(lines.slice(1, closed ? -1 : undefined)) };
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Write the block back. Parts left empty in the form are dropped. */
export function infoboxToMarkdown(box: Infobox): string {
	const out: string[] = [];
	let folding = false;
	let table = false;
	/** rows of one table sit on neighbouring lines; everything else is a block of its own */
	const push = (md: string, isRow = false) => {
		if (out.length && !(isRow && table)) out.push('');
		out.push(md);
		table = isRow;
	};
	const endFold = () => {
		if (folding) out.push(':::');
		folding = table = false;
	};
	for (const it of box.items) {
		if (it.type === 'row') {
			const cells = it.cells.map(cell);
			while (cells.length > 2 && !cells[cells.length - 1]) cells.pop();
			if (cells.some(Boolean)) push(`| ${cells.map((c) => c || ' ').join(' | ')} |`, true);
		} else if (it.type === 'line') {
			const text = it.text
				.split('\n')
				.map((l) => l.trim())
				.filter(Boolean)
				.map((l) => l.replace(/^:::/, '\\:::'))
				.join('\\\n');
			if (text) push(text);
		} else if (it.type === 'image') {
			const caption = flat(it.caption).replace(/"/g, "'");
			if (it.src) push(`![${flat(it.alt).replace(/[[\]]/g, ' ')}](${it.src}${caption ? ` "${caption}"` : ''})`);
		} else if (it.type === 'band') {
			if (!flat(it.text)) continue;
			endFold();
			push(`#### ${flat(it.text)}`);
		} else if (it.type === 'section') {
			endFold();
			const title = flat(it.title);
			if (!title) continue;
			if (it.fold === 'none') push(`## ${title}`);
			else {
				push(`:::details ${title}${it.fold === 'open' ? ' {open}' : ''}`);
				folding = true;
			}
		} else if (it.text.trim()) push(it.text.replace(/^\n+|\s+$/g, ''), RULE.test(it.text) && table);
	}
	endFold();
	return [infoboxHead({ ...box, title: flat(box.title) }), ...out, ':::'].join('\n');
}

const row = (label = ''): InfoboxItem => ({ type: 'row', cells: [label, ''] });

/** What a new infobox starts with. Unfilled parts are dropped when it is added. */
export const STARTERS = {
	facts: (): InfoboxItem[] => [row(), row(), row()],
	links: (): InfoboxItem[] => [{ type: 'section', title: '', fold: 'none' }, { type: 'line', text: '' }, { type: 'line', text: '' }]
};
