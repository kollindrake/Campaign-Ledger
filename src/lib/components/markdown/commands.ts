// Text edits behind the Markdown editor's toolbar and keys. Each takes the
// source and the selection and returns one replacement (from..to → insert) and
// where the selection goes afterwards, so the editor can apply it as a single
// undoable browser edit. Pure functions: tested in commands.test.ts.

export interface Sel {
	text: string;
	start: number;
	end: number;
}
export interface Edit {
	from: number;
	to: number;
	insert: string;
	selStart: number;
	selEnd: number;
}

const lineStart = (t: string, i: number) => t.lastIndexOf('\n', i - 1) + 1;
const lineEnd = (t: string, i: number) => {
	const k = t.indexOf('\n', i);
	return k < 0 ? t.length : k;
};
/** The whole lines the selection touches. */
function lines(s: Sel) {
	const from = lineStart(s.text, s.start);
	// a selection ending at the start of a line doesn't include that line
	const endAt = s.end > s.start && s.text[s.end - 1] === '\n' ? s.end - 1 : s.end;
	const to = lineEnd(s.text, Math.max(endAt, from));
	return { from, to, list: s.text.slice(from, to).split('\n') };
}

/** Wrap the selection in a pair of markers, or unwrap it if it is already wrapped. */
export function wrap(s: Sel, open: string, close: string, placeholder: string): Edit {
	const { text, start, end } = s;
	if (start === end) {
		const insert = open + placeholder + close;
		return { from: start, to: end, insert, selStart: start + open.length, selEnd: start + open.length + placeholder.length };
	}
	const sel = text.slice(start, end);
	if (sel.startsWith(open) && sel.endsWith(close) && sel.length >= open.length + close.length) {
		const inner = sel.slice(open.length, sel.length - close.length);
		return { from: start, to: end, insert: inner, selStart: start, selEnd: start + inner.length };
	}
	if (text.slice(start - open.length, start) === open && text.slice(end, end + close.length) === close) {
		const inner = sel;
		return { from: start - open.length, to: end + close.length, insert: inner, selStart: start - open.length, selEnd: start - open.length + inner.length };
	}
	// keep spaces the author selected outside the markers
	const lead = /^\s*/.exec(sel)![0];
	const trail = /\s*$/.exec(sel.slice(lead.length))![0];
	const core = sel.slice(lead.length, sel.length - trail.length);
	const insert = lead + open + core + close + trail;
	return { from: start, to: end, insert, selStart: start + lead.length + open.length, selEnd: start + lead.length + open.length + core.length };
}

/** Insert text at the caret (replacing any selection) and put the caret after it. */
export function insertInline(s: Sel, insert: string): Edit {
	return { from: s.start, to: s.end, insert, selStart: s.start + insert.length, selEnd: s.start + insert.length };
}

/** Put a block on its own, with blank lines around it. Selects `selFrom..selTo` inside the block (default: the end). */
export function insertBlock(s: Sel, block: string, selFrom = block.length, selTo = selFrom): Edit {
	const { text } = s;
	const before = text.slice(0, s.start);
	const after = text.slice(s.end);
	const pre = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
	const post = !after ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
	const insert = pre + block + post;
	const base = s.start + pre.length;
	return { from: s.start, to: s.end, insert, selStart: base + selFrom, selEnd: base + selTo };
}

/** Wrap the selected lines in a :::container (or a code fence), or start an empty one. */
export function container(s: Sel, kind: string, arg: string, placeholder: string, close = ':::'): Edit {
	const head = (kind === '```' ? '```' : `:::${kind}`) + (arg ? ` ${arg}` : '');
	if (s.start !== s.end) {
		const l = lines(s);
		const body = l.list.join('\n');
		const block = `${head}\n${body}\n${close}`;
		return insertBlock({ text: s.text, start: l.from, end: l.to }, block, head.length + 1, head.length + 1 + body.length);
	}
	const block = `${head}\n${placeholder}\n${close}`;
	return insertBlock(s, block, head.length + 1, head.length + 1 + placeholder.length);
}

export function columns(s: Sel): Edit {
	const block = ':::columns\nLeft column\n+++\nRight column\n:::';
	return insertBlock(s, block, 11, 22);
}

const LIST_PREFIX = /^(\s*)(?:[-*] \[[ xX]\] |[-*] |\d{1,9}[.)] |> ?)/;

/** Turn the selected lines into a list or quote, or back into paragraphs if they already are one. */
export function prefixLines(s: Sel, prefix: string): Edit {
	const l = lines(s);
	const kind = (p: string) => (p.startsWith('- [') ? 'task' : /\d/.test(p) ? 'ol' : p.startsWith('>') ? 'quote' : 'ul');
	const want = kind(prefix);
	const has = (line: string) => {
		const m = LIST_PREFIX.exec(line);
		return !!m && kind(m[0].trim() + ' ') === want;
	};
	const filled = l.list.filter((x) => x.trim());
	const removing = filled.length > 0 && filled.every(has);
	let n = 0;
	const out = l.list.map((line) => {
		if (!line.trim() && l.list.length > 1) return line;
		if (removing) return line.replace(LIST_PREFIX, '$1');
		const indentStr = /^\s*/.exec(line)![0];
		const bare = line.replace(LIST_PREFIX, '$1').slice(indentStr.length);
		const p = want === 'ol' ? `${++n}. ` : prefix;
		return indentStr + p + bare;
	});
	const insert = out.join('\n');
	if (l.list.length === 1 && s.start === s.end) {
		const caret = l.from + insert.length;
		return { from: l.from, to: l.to, insert, selStart: caret, selEnd: caret };
	}
	return { from: l.from, to: l.to, insert, selStart: l.from, selEnd: l.from + insert.length };
}

/** Make the current line a heading of this level, or a paragraph again if it already is one. */
export function heading(s: Sel, level: 2 | 3 | 4): Edit {
	const l = lines({ ...s, end: s.start });
	const line = l.list[0];
	const m = /^(#{1,6})\s+/.exec(line);
	const bare = line.replace(/^#{1,6}\s+/, '').replace(LIST_PREFIX, '');
	const marks = '#'.repeat(level);
	const insert = m && m[1].length === level ? bare : `${marks} ${bare || 'Heading'}`;
	const selStart = l.from + (insert === bare ? 0 : marks.length + 1);
	return { from: l.from, to: l.to, insert, selStart, selEnd: l.from + insert.length };
}

/** Set the alignment of the selected paragraphs or headings; null goes back to the default. */
export function align(s: Sel, a: 'center' | 'right' | 'justify' | null): Edit {
	const l = lines(s);
	const out = l.list.map((line) => {
		if (!line.trim()) return line;
		const m = /^(#{1,6}\s+)?(\{(?:left|center|right|justify)\}\s*)?/.exec(line)!;
		const rest = line.slice(m[0].length);
		return (m[1] ?? '') + (a ? `{${a}} ` : '') + rest;
	});
	const insert = out.join('\n');
	return { from: l.from, to: l.to, insert, selStart: l.from + insert.length, selEnd: l.from + insert.length };
}

/** A web link around the selection, with the address selected to type over. */
export function link(s: Sel): Edit {
	const sel = s.text.slice(s.start, s.end);
	if (/^https?:\/\/\S+$/.test(sel)) {
		const insert = `[link text](${sel})`;
		return { from: s.start, to: s.end, insert, selStart: s.start + 1, selEnd: s.start + 10 };
	}
	const label = sel || 'link text';
	const insert = `[${label}](https://)`;
	if (!sel) return { from: s.start, to: s.end, insert, selStart: s.start + 1, selEnd: s.start + 1 + label.length };
	const at = s.start + label.length + 3;
	return { from: s.start, to: s.end, insert, selStart: at, selEnd: at + 8 };
}

/** Add a numbered footnote marker here and its definition at the end, with the caret in the definition. */
export function footnote(s: Sel): Edit {
	const used = [...s.text.matchAll(/\[\^(\d+)\]/g)].map((m) => Number(m[1]));
	const n = (used.length ? Math.max(...used) : 0) + 1;
	const marker = `[^${n}]`;
	const tail = s.text.slice(s.end).replace(/\s+$/, '');
	const body = s.text.slice(0, s.end) + marker + tail;
	const def = `${/(^|\n)\[\^[^\]\n]+\]:[^\n]*$/.test(body) ? '\n' : '\n\n'}[^${n}]: `;
	const insert = marker + tail + def + 'Footnote text';
	const caret = s.end + marker.length + tail.length + def.length;
	return { from: s.end, to: s.text.length, insert, selStart: caret, selEnd: caret + 'Footnote text'.length };
}

/** Whether the caret's line is a list item. */
export function onListLine(s: Sel): boolean {
	const ls = lineStart(s.text, s.start);
	return /^\s*(?:[-*]|\d{1,9}[.)])\s/.test(s.text.slice(ls, lineEnd(s.text, s.start)));
}

/** Indent (+1) or outdent (-1) the selected list lines by two spaces. */
export function indentLines(s: Sel, dir: 1 | -1): Edit {
	const l = lines(s);
	let first = 0;
	let total = 0;
	const out = l.list.map((line, i) => {
		if (dir > 0) {
			if (i === 0) first = 2;
			total += 2;
			return '  ' + line;
		}
		const cut = Math.min(2, /^ */.exec(line)![0].length);
		if (i === 0) first = -cut;
		total -= cut;
		return line.slice(cut);
	});
	const insert = out.join('\n');
	return { from: l.from, to: l.to, insert, selStart: Math.max(l.from, s.start + first), selEnd: Math.max(l.from, s.end + total) };
}

/** Enter in a list item starts the next one; Enter on an empty item ends the list. Null when not in a list. */
export function continueList(s: Sel): Edit | null {
	if (s.start !== s.end) return null;
	const ls = lineStart(s.text, s.start);
	const line = s.text.slice(ls, lineEnd(s.text, s.start));
	const m = /^(\s*)([-*] \[[ xX]\] |[-*] |(\d{1,9})([.)]) |> ?)/.exec(line);
	if (!m || s.start < ls + m[0].length) return null;
	if (!line.slice(m[0].length).trim()) {
		// empty item: end the list (clear the marker)
		// empty item: a nested one moves out a level; a top-level one ends the list with a blank line
		if (m[1].length >= 2) {
			const insert = m[1].slice(2) + m[2];
			return { from: ls, to: ls + line.length, insert, selStart: ls + insert.length, selEnd: ls + insert.length };
		}
		return { from: ls, to: ls + line.length, insert: '\n', selStart: ls + 1, selEnd: ls + 1 };
	}
	const next = m[3] ? `${Number(m[3]) + 1}${m[4]} ` : m[2].startsWith('- [') || m[2].startsWith('* [') ? `${m[2][0]} [ ] ` : m[2].startsWith('>') ? '> ' : m[2];
	const insert = '\n' + m[1] + next;
	return { from: s.start, to: s.end, insert, selStart: s.start + insert.length, selEnd: s.start + insert.length };
}
