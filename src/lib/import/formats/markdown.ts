import { parse as parseYaml } from 'yaml';
import { flatten, rowsFromRecords, type Json } from './records';

// Markdown for the Data Import tool. Each note becomes one record, the way
// Obsidian and most wiki exports keep them: YAML front matter fields become
// columns, the title comes from the front matter, the first top-level
// heading or the file name, and the rest of the note is the text. A note
// that is only a table (| a | b |) is read as rows instead.

const FRONT = /^﻿?---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

export interface NoteRecord {
	record: Record<string, string>;
	warnings: string[];
}

function baseName(path: string) {
	const file = path.split('/').pop() ?? path;
	return file.replace(/\.(md|markdown)$/i, '');
}

/** Tags written in the text (#tag, #nested/tag), outside code. */
function inlineTags(md: string): string[] {
	const plain = md.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
	const out = new Set<string>();
	for (const m of plain.matchAll(/(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu)) if (!/^\d+$/.test(m[2])) out.add(m[2]);
	return [...out];
}

export function parseNote(text: string, path: string): NoteRecord {
	const warnings: string[] = [];
	let body = text.replace(/^﻿/, '');
	let front: Record<string, Json> = {};
	const m = FRONT.exec(body);
	if (m) {
		try {
			const parsed = parseYaml(m[1], { maxAliasCount: 50 }) as Json;
			if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) front = parsed;
			else if (parsed !== null) warnings.push(`${path}: the front matter is not a list of fields; it was skipped.`);
		} catch (e) {
			warnings.push(`${path}: the front matter could not be read (${(e as Error).message.split('\n')[0]}); it was skipped.`);
		}
		body = body.slice(m[0].length);
	}
	let title = typeof front.title === 'string' ? front.title : typeof front.name === 'string' ? front.name : '';
	if (!title) {
		const h1 = /^[ \t]*#[ \t]+(.+?)[ \t#]*$/m.exec(body);
		// only a heading at the top names the note
		if (h1 && body.slice(0, h1.index).trim() === '') {
			title = h1[1].trim();
			body = body.slice(h1.index + h1[0].length);
		}
	}
	if (!title) title = baseName(path);
	const fmTags = front.tags ?? front.tag;
	const tags = new Set<string>(
		(Array.isArray(fmTags) ? fmTags.map(String) : typeof fmTags === 'string' ? fmTags.split(/[,\s]+/) : []).map((t) => t.replace(/^#/, '').trim()).filter(Boolean)
	);
	for (const t of inlineTags(body)) tags.add(t);
	const { title: _t, name: _n, tags: _tg, tag: _tg2, ...rest } = front;
	const folder = path.includes('/') ? path.split('/').slice(0, -1).join('/') : '';
	return {
		record: { title, ...flatten(rest), content: body.trim(), tags: [...tags].join(', '), folder, file: path },
		warnings
	};
}

/** A note that holds a single pipe table and nothing else worth importing. */
export function noteTable(text: string): { columns: string[]; rows: string[][] } | null {
	const lines = text.replace(FRONT, '').split(/\r?\n/);
	const start = lines.findIndex((l, i) => /^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? ''));
	if (start < 0) return null;
	let end = start + 2;
	while (end < lines.length && /^\s*\|.*\|\s*$/.test(lines[end])) end++;
	const outside = [...lines.slice(0, start), ...lines.slice(end)].filter((l) => l.trim() && !/^\s*#/.test(l));
	if (outside.length > 2) return null;
	const cells = (l: string) =>
		l
			.trim()
			.replace(/^\||\|$/g, '')
			.split(/(?<!\\)\|/)
			.map((c) => c.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n'));
	const columns = cells(lines[start]);
	const rows = lines.slice(start + 2, end).map((l) => {
		const r = cells(l);
		return columns.map((_, i) => r[i] ?? '');
	});
	return { columns, rows };
}

/** Several notes (a folder or a vault in a ZIP archive) as one table. */
export function notesTable(files: { path: string; text: string }[]): { columns: string[]; rows: string[][]; warnings: string[] } {
	if (files.length === 1) {
		const t = noteTable(files[0].text);
		if (t) return { ...t, warnings: [] };
	}
	const warnings: string[] = [];
	const records = files.map((f) => {
		const n = parseNote(f.text, f.path);
		warnings.push(...n.warnings);
		return n.record;
	});
	return { ...rowsFromRecords(records), warnings };
}
