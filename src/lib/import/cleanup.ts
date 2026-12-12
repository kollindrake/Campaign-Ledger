import type { ImportField } from './schema';
import type { DraftRecord } from './records';
import {
	decodeEntities,
	htmlToMarkdown,
	isIsoDate,
	parseBoolean,
	parseNumber,
	parseVisibility,
	splitTags,
	standardDate,
	standardNumber,
	standardTag,
	stripHtml,
	uniqueTags
} from './values';

// The Refine Data cleanup tools. Each tool is a pure function from one value
// to another; it never runs on its own. The wizard first asks for a preview
// (every value that would change, before and after, and how many records),
// shows it, and only applies those exact changes when the user confirms. So
// nothing destructive happens silently, and undo can restore each value.

export interface CleanupArgs {
	find?: string;
	replace?: string;
	regex?: boolean;
	matchCase?: boolean;
	value?: string;
	chars?: string;
	dayFirst?: boolean;
	defaultVisibility?: 'gm' | 'members';
	knownTags?: string[];
}

export interface CleanupOp {
	id: string;
	label: string;
	group: 'text' | 'correction';
	/** one line under the label */
	help: string;
	/** which arguments the tool asks for */
	args?: ('find' | 'value' | 'chars')[];
	/** fields the tool makes sense for; others are left alone */
	appliesTo?: (f: ImportField) => boolean;
	run: (value: string, args: CleanupArgs, field: ImportField | undefined) => string;
}

const textual = (f: ImportField) => f.type === 'text' || f.type === 'markdown' || f.type === 'tags' || f.type === 'directory' || f.type === 'reference' || f.type === 'references';
const titleWord = (w: string, i: number) => {
	const small = /^(a|an|and|as|at|but|by|for|in|nor|of|on|or|the|to|vs?\.?|via)$/i;
	if (i > 0 && small.test(w)) return w.toLocaleLowerCase();
	return w.charAt(0).toLocaleUpperCase() + w.slice(1).toLocaleLowerCase();
};

function escapeRe(s: string) {
	return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const CLEANUP_OPS: CleanupOp[] = [
	// ---- text ----
	{ id: 'trim', label: 'Trim spaces', group: 'text', help: 'Remove spaces and tabs at the start and end.', run: (v) => v.trim() },
	{ id: 'collapse-spaces', label: 'Remove repeated spaces', group: 'text', help: 'Two or more spaces become one. Line breaks are kept.', run: (v) => v.replace(/[ \t ]{2,}/g, ' ') },
	{ id: 'empty-lines', label: 'Remove empty lines', group: 'text', help: 'Blank lines are removed (paragraph breaks in Markdown too).', run: (v) => v.replace(/(\r\n|\r|\n)([ \t]*(\r\n|\r|\n))+/g, '$1') },
	{ id: 'line-endings', label: 'Normalize line endings', group: 'text', help: 'Windows and old Mac line endings become plain line breaks.', run: (v) => v.replace(/\r\n?/g, '\n') },
	{ id: 'title-case', label: 'Title Case', group: 'text', help: 'Capitalize Each Word (small words stay lowercase).', appliesTo: textual, run: (v) => v.replace(/[\p{L}\p{N}'’]+/gu, (w, offset: number) => titleWord(w, offset === 0 ? 0 : 1)) },
	{ id: 'upper', label: 'UPPERCASE', group: 'text', help: 'Every letter uppercase.', appliesTo: textual, run: (v) => v.toLocaleUpperCase() },
	{ id: 'lower', label: 'lowercase', group: 'text', help: 'Every letter lowercase.', appliesTo: textual, run: (v) => v.toLocaleLowerCase() },
	{ id: 'capitalize', label: 'Capitalize first letter', group: 'text', help: 'Only the first letter of the value becomes uppercase.', run: (v) => v.replace(/^(\s*)(\p{L})/u, (_m, s: string, c: string) => s + c.toLocaleUpperCase()) },
	{
		id: 'replace',
		label: 'Find and replace',
		group: 'text',
		help: 'Replace every match. Regular expressions are supported.',
		args: ['find'],
		run: (v, a) => {
			if (!a.find) return v;
			let re: RegExp;
			try {
				re = new RegExp(a.regex ? a.find : escapeRe(a.find), a.matchCase ? 'g' : 'gi');
			} catch {
				return v;
			}
			return v.replace(re, a.replace ?? '');
		}
	},
	{
		id: 'remove-chars',
		label: 'Remove characters',
		group: 'text',
		help: 'Remove every one of the characters you list (e.g. *#_).',
		args: ['chars'],
		run: (v, a) => (a.chars ? v.replace(new RegExp(`[${escapeRe(a.chars)}]`, 'g'), '') : v)
	},
	{
		id: 'normalize-special',
		label: 'Normalize special characters',
		group: 'text',
		help: 'Curly quotes, long dashes, non-breaking and invisible spaces become plain ones; accents are kept.',
		run: (v) =>
			v
				.normalize('NFC')
				.replace(/[‘’‛′]/g, "'")
				.replace(/[“”‟″]/g, '"')
				.replace(/[–—−]/g, '-')
				.replace(/…/g, '...')
				.replace(/[   ]/g, ' ')
				.replace(/[​-‍﻿]/g, '')
	},
	{ id: 'strip-html', label: 'Remove HTML formatting', group: 'text', help: 'Remove every HTML tag, keeping the text.', run: (v) => (/<[a-z/!]/i.test(v) ? stripHtml(v) : decodeEntities(v)) },
	{
		id: 'html-to-markdown',
		label: 'Convert HTML to Markdown',
		group: 'text',
		help: 'Headings, bold, italic, links and lists become Markdown. Existing Markdown is kept.',
		run: (v) => (/<[a-z/!]/i.test(v) ? htmlToMarkdown(v) : v)
	},
	// ---- correction ----
	{ id: 'fill-empty', label: 'Replace empty values', group: 'correction', help: 'Fill empty cells with a value.', args: ['value'], run: (v, a) => (v.trim() ? v : (a.value ?? '')) },
	{
		id: 'fix-numbers',
		label: 'Standardize numbers',
		group: 'correction',
		help: '“1,200”, “12th”, “3,5” become 1200, 12, 3.5. Text that isn’t a number is left alone.',
		appliesTo: (f) => f.type === 'number' || f.key.startsWith('prop:'),
		run: (v) => (parseNumber(v) !== null ? v : (standardNumber(v) ?? v))
	},
	{
		id: 'fix-dates',
		label: 'Standardize dates',
		group: 'correction',
		help: 'Dates become YYYY-MM-DD. 03/04/2024 is read month first unless “day first” is set.',
		appliesTo: (f) => f.type === 'date',
		run: (v, a) => (isIsoDate(v) || !v.trim() ? v : (standardDate(v, a.dayFirst)?.iso ?? v))
	},
	{
		id: 'fix-booleans',
		label: 'Normalize yes/no values',
		group: 'correction',
		help: 'true, Y, 1, x, ✓ become Yes; false, N, 0 become No.',
		appliesTo: (f) => f.type === 'boolean',
		run: (v) => {
			const b = v.trim() ? parseBoolean(v) : null;
			return b === null ? v : b ? 'Yes' : 'No';
		}
	},
	{
		id: 'standardize-tags',
		label: 'Standardize tags',
		group: 'correction',
		help: 'Tags use the campaign’s existing spelling, are separated by “, ” and lose a leading #.',
		appliesTo: (f) => f.type === 'tags',
		run: (v, a) => {
			const known = new Map((a.knownTags ?? []).map((t) => [t.toLocaleLowerCase(), t]));
			return splitTags(v)
				.map((t) => standardTag(t, known))
				.join(', ');
		}
	},
	{ id: 'dedupe-tags', label: 'Remove duplicate tags', group: 'correction', help: 'A tag repeated in the same cell (any case) is kept once.', appliesTo: (f) => f.type === 'tags', run: (v) => uniqueTags(splitTags(v)).join(', ') },
	{
		id: 'fix-visibility',
		label: 'Resolve invalid visibility',
		group: 'correction',
		help: 'Words like everyone, public, secret become Players or GM; anything unreadable gets the import default.',
		appliesTo: (f) => f.type === 'visibility',
		run: (v, a) => {
			if (!v.trim()) return v;
			const p = parseVisibility(v);
			return p === 'members' ? 'Players' : p === 'gm' ? 'GM' : a.defaultVisibility === 'members' ? 'Players' : 'GM';
		}
	},
	{ id: 'set-value', label: 'Set value', group: 'correction', help: 'Set the cells to one value (e.g. correct directory assignments).', args: ['value'], run: (_v, a) => a.value ?? '' }
];

export interface CleanupTarget {
	/** fields to change */
	fields: string[];
	/** records to change; null = every record that isn't excluded */
	rids: string[] | null;
	/** only cells that are empty */
	emptyOnly: boolean;
	/** only these cells (rid -> fields), for "selected cells" */
	cells?: Record<string, string[]>;
}

export interface CleanupChange {
	rid: string;
	field: string;
	before: string;
	after: string;
}

/** Every value a tool would change, without changing anything. */
export function cleanupPreview(records: DraftRecord[], op: CleanupOp, target: CleanupTarget, args: CleanupArgs, fields?: Map<string, ImportField>): { changes: CleanupChange[]; records: number } {
	const allow = target.rids ? new Set(target.rids) : null;
	const changes: CleanupChange[] = [];
	const touched = new Set<string>();
	for (const r of records) {
		if (r.excluded && !allow) continue;
		if (allow && !allow.has(r.rid)) continue;
		const keys = target.cells ? (target.cells[r.rid] ?? []) : target.fields;
		for (const key of keys) {
			const f = fields?.get(key);
			if (f && op.appliesTo && !op.appliesTo(f)) continue;
			const before = r.values[key] ?? '';
			if (target.emptyOnly && before.trim()) continue;
			const after = op.run(before, args, f);
			if (after !== before) {
				changes.push({ rid: r.rid, field: key, before, after });
				touched.add(r.rid);
			}
		}
	}
	return { changes, records: touched.size };
}

/** Apply previewed changes (only those), returning new record objects for the ones that changed. */
export function applyCleanup(records: DraftRecord[], changes: CleanupChange[]): DraftRecord[] {
	const byRid = new Map<string, CleanupChange[]>();
	for (const c of changes) {
		const list = byRid.get(c.rid);
		if (list) list.push(c);
		else byRid.set(c.rid, [c]);
	}
	return records.map((r) => {
		const list = byRid.get(r.rid);
		if (!list) return r;
		const values = { ...r.values };
		for (const c of list) values[c.field] = c.after;
		return { ...r, values };
	});
}
