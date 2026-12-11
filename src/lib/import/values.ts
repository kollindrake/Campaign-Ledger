// Reading and normalizing imported text: names, visibility, booleans,
// numbers, dates, tags, directory paths, references and HTML. Shared by the
// wizard (checks and cleanup tools) and the server (which reads every value
// again before writing), so both agree on what a value means. Every function
// is deterministic: the same text always gives the same result.

/** Lowercase, accents and punctuation removed, spaces collapsed, a leading "the" dropped. */
export function normName(s: string): string {
	return s
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLocaleLowerCase()
		.replace(/[’'`"]/g, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
		.replace(/^the /, '');
}

/** Column and field names compared loosely: "Parent_Directory" = "parent directory" = "ParentDirectory". */
export function normKey(s: string): string {
	return s
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.toLocaleLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '');
}

// ---------- visibility, booleans, numbers ----------

const PLAYERS = new Set(['players', 'player', 'members', 'member', 'everyone', 'all', 'public', 'shared', 'visible', 'open', 'party', 'yes', 'true']);
const GM = new Set(['gm', 'gms', 'gmonly', 'gamemaster', 'dm', 'dmonly', 'hidden', 'secret', 'private', 'restricted', 'no', 'false']);

export function parseVisibility(s: string): 'members' | 'gm' | null {
	const k = s.toLocaleLowerCase().replace(/[^a-z]/g, '');
	if (!k) return null;
	if (PLAYERS.has(k)) return 'members';
	if (GM.has(k) || k === 'gamemasteronly') return 'gm';
	return null;
}

export const visibilityText = (v: 'members' | 'gm') => (v === 'gm' ? 'GM' : 'Players');

export function parseBoolean(s: string): boolean | null {
	const k = s.trim().toLocaleLowerCase();
	if (['true', 'yes', 'y', '1', 'x', '✓', '✔', 'on', 'checked', 'done'].includes(k)) return true;
	if (['false', 'no', 'n', '0', '', 'off', 'unchecked', '-'].includes(k)) return false;
	return null;
}

export function parseNumber(s: string): number | null {
	const t = s.trim();
	if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
	const n = Number(t);
	return Number.isFinite(n) ? n : null;
}

/** A number written loosely ("1,200", "12th", "€5", "3.5 kg") in plain form, or null. */
export function standardNumber(s: string): string | null {
	const t = s.trim();
	if (parseNumber(t) !== null) return String(Number(t));
	let m = /^[^\d-]{0,3}(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)(?:st|nd|rd|th)?\s*[\p{L}%]{0,6}\.?$/u.exec(t);
	if (m) return String(Number(m[1].replace(/,/g, '')));
	// European decimal comma: "3,5"
	m = /^(-?\d+),(\d{1,2})$/.exec(t);
	if (m) return String(Number(`${m[1]}.${m[2]}`));
	return null;
}

// ---------- real-world dates (session dates) ----------

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const pad = (n: number) => String(n).padStart(2, '0');
function validYmd(y: number, m: number, d: number): string | null {
	if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1) return null;
	const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
	return d <= days ? `${y}-${pad(m)}-${pad(d)}` : null;
}

export function isIsoDate(s: string): boolean {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
	return !!m && validYmd(+m[1], +m[2], +m[3]) !== null;
}

/**
 * A date written another way as YYYY-MM-DD. `ambiguous` is set for day/month
 * orders that could be read both ways (03/04/2024); those are read
 * month-first unless `dayFirst`.
 */
export function standardDate(s: string, dayFirst = false): { iso: string; ambiguous: boolean } | null {
	const t = s.trim().replace(/\s+/g, ' ');
	if (!t) return null;
	let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(t);
	if (m) {
		const iso = validYmd(+m[1], +m[2], +m[3]);
		return iso ? { iso, ambiguous: false } : null;
	}
	m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(t);
	if (m) {
		let y = +m[3];
		if (m[3].length === 2) y += y < 70 ? 2000 : 1900;
		const a = +m[1];
		const b = +m[2];
		if (a > 12 && b <= 12) return validYmd(y, b, a) ? { iso: validYmd(y, b, a)!, ambiguous: false } : null;
		if (b > 12 && a <= 12) return validYmd(y, a, b) ? { iso: validYmd(y, a, b)!, ambiguous: false } : null;
		const iso = dayFirst ? validYmd(y, b, a) : validYmd(y, a, b);
		return iso ? { iso, ambiguous: a !== b } : null;
	}
	// "March 5, 2024", "5 March 2024", "Mar 5 2024"
	const month = (w: string) => {
		const k = w.toLocaleLowerCase().replace(/\.$/, '');
		const i = MONTHS.findIndex((x) => x === k || (k.length >= 3 && x.startsWith(k)));
		return i < 0 ? 0 : i + 1;
	};
	m = /^([A-Za-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(t);
	if (m && month(m[1])) {
		const iso = validYmd(+m[3], month(m[1]), +m[2]);
		return iso ? { iso, ambiguous: false } : null;
	}
	m = /^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]+)\.?,? (\d{4})$/.exec(t);
	if (m && month(m[2])) {
		const iso = validYmd(+m[3], month(m[2]), +m[1]);
		return iso ? { iso, ambiguous: false } : null;
	}
	return null;
}

// ---------- in-world dates (events) ----------

/** "1452-3-14", "1452/03/14" or "14 Frostfall 1452" in a calendar with these months. */
export function parseWorldDate(s: string, months: { name: string }[]): { year: number; month: number; day: number } | null {
	const t = s.trim();
	let m = /^(-?\d+)[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
	if (m) return { year: +m[1], month: +m[2], day: +m[3] };
	const monthIndex = (w: string) => months.findIndex((x) => normName(x.name) === normName(w)) + 1;
	m = /^(\d{1,2})(?:st|nd|rd|th)? (?:of )?(.+?),? (-?\d+)$/i.exec(t);
	if (m && monthIndex(m[2])) return { year: +m[3], month: monthIndex(m[2]), day: +m[1] };
	m = /^(.+?) (\d{1,2})(?:st|nd|rd|th)?,? (-?\d+)$/i.exec(t);
	if (m && monthIndex(m[1])) return { year: +m[3], month: monthIndex(m[1]), day: +m[2] };
	return null;
}

// ---------- tags ----------

/** Tags from a cell: separated by commas, semicolons or line breaks; a leading # is dropped. */
export function splitTags(s: string): string[] {
	return s
		.split(/[,;\n]+/)
		.map((t) => t.trim().replace(/^#/, '').replace(/\s+/g, ' '))
		.filter(Boolean);
}

/** Tags with case-insensitive repeats removed (the first spelling wins). */
export function uniqueTags(tags: string[]): string[] {
	const seen = new Set<string>();
	return tags.filter((t) => {
		const k = t.toLocaleLowerCase();
		return !seen.has(k) && !!seen.add(k);
	});
}

/** One tag in the campaign's spelling when it already exists, else Title Case words kept as typed. */
export function standardTag(t: string, known: Map<string, string>): string {
	const clean = t.trim().replace(/^#/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
	return known.get(clean.toLocaleLowerCase()) ?? clean;
}

// ---------- directories and references ----------

/** "World / Locations / Cities", "Locations > Cities", "Locations\Cities" -> ["Locations", "Cities"]. */
export function directorySegments(s: string): string[] {
	const parts = s
		.split(/\s*(?:\/|>|\\|»|::)\s*/)
		.map((p) => p.trim().replace(/\s+/g, ' '))
		.filter(Boolean);
	if (parts.length && /^world$/i.test(parts[0])) parts.shift();
	return parts;
}

/** Several names or ids in one cell: semicolons, line breaks or (when nothing else) commas. */
export function splitRefs(s: string): string[] {
	const t = s.trim();
	if (!t) return [];
	const sep = /[;\n]/.test(t) ? /[;\n]+/ : /,/;
	return t
		.split(sep)
		.map((x) => x.trim().replace(/^\[\[(.+?)(\|.*)?\]\]$/, '$1'))
		.filter(Boolean);
}

/** "Member of: Brotherhood of Steel; Ally: Jane" -> typed links. */
export function parseRelations(s: string): { type: string | null; target: string }[] {
	return splitRefs(s.includes(';') || s.includes('\n') ? s : s.replace(/,/g, ';')).map((part) => {
		const m = /^([^:]{1,60}):\s*(.+)$/.exec(part);
		return m ? { type: m[1].trim(), target: m[2].trim().replace(/^\[\[(.+?)(\|.*)?\]\]$/, '$1') } : { type: null, target: part };
	});
}

// ---------- similarity ----------

function trigrams(s: string): Set<string> {
	const t = `  ${s} `;
	const out = new Set<string>();
	for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3));
	return out;
}

/** 0..1 similarity of two normalized names (trigram Dice coefficient). */
export function similarity(a: string, b: string): number {
	if (a === b) return 1;
	if (!a || !b) return 0;
	const A = trigrams(a);
	const B = trigrams(b);
	let both = 0;
	for (const g of A) if (B.has(g)) both++;
	return (2 * both) / (A.size + B.size);
}

export const SIMILAR = 0.72;

/** An index of names for "similar name" lookups without comparing every pair. */
export class NameIndex<T> {
	private byGram = new Map<string, number[]>();
	private items: { norm: string; item: T }[] = [];

	add(norm: string, item: T) {
		const i = this.items.length;
		this.items.push({ norm, item });
		for (const g of trigrams(norm)) {
			const list = this.byGram.get(g);
			if (list) list.push(i);
			else this.byGram.set(g, [i]);
		}
	}

	/** Items whose name is at least `min` similar, best first (exact matches included). */
	similar(norm: string, min = SIMILAR, limit = 5): { item: T; score: number }[] {
		const grams = trigrams(norm);
		const hits = new Map<number, number>();
		for (const g of grams) {
			const list = this.byGram.get(g);
			// very common trigrams say little and cost a lot
			if (!list || list.length > 5000) continue;
			for (const i of list) hits.set(i, (hits.get(i) ?? 0) + 1);
		}
		const out: { item: T; score: number }[] = [];
		for (const [i, n] of hits) {
			const other = this.items[i];
			const upper = (2 * n) / (grams.size + trigrams(other.norm).size);
			if (upper < min) continue;
			out.push({ item: other.item, score: upper });
		}
		return out.sort((a, b) => b.score - a.score).slice(0, limit);
	}
}

// ---------- HTML ----------

export function looksLikeHtml(s: string): boolean {
	return /<\/?(p|br|div|span|b|strong|i|em|u|a|ul|ol|li|h[1-6]|table|tr|td|th|img|script|style|blockquote|pre|code|hr)\b[^>]*>/i.test(s);
}

const HTML_ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©' };

export function decodeEntities(s: string): string {
	return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
		if (e[0] === '#') {
			const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
			return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
		}
		return HTML_ENTITY[e.toLowerCase()] ?? m;
	});
}

/** Remove every tag (script and style with their content), keeping the text. */
export function stripHtml(s: string): string {
	return decodeEntities(
		s
			.replace(/<(script|style|iframe|object|embed|template)\b[\s\S]*?<\/\1\s*>/gi, '')
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(/<br\s*\/?>/gi, '\n')
			.replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, '\n')
			.replace(/<[^>]+>/g, '')
	)
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/**
 * HTML to Campaign Ledger Markdown: headings, paragraphs, line breaks, bold,
 * italic, strike, code, links (http, https and mailto only), lists,
 * blockquotes and rules. Scripts, styles, event handlers and every other tag
 * are dropped, keeping their text.
 */
export function htmlToMarkdown(html: string): string {
	let s = html
		.replace(/\r\n?/g, '\n')
		.replace(/<(script|style|iframe|object|embed|template|head)\b[\s\S]*?<\/\1\s*>/gi, '')
		.replace(/<!--[\s\S]*?-->/g, '');
	const inline = (t: string) =>
		t
			.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
			.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
			.replace(/<(s|strike|del)\b[^>]*>([\s\S]*?)<\/\1>/gi, '~~$2~~')
			.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
			.replace(/<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, text: string) =>
				/^(https?:|mailto:)/i.test(href.trim()) ? `[${text}](${href.trim()})` : text
			)
			.replace(/<br\s*\/?>/gi, '\n');
	s = inline(s);
	s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, n: string, t: string) => `\n\n${'#'.repeat(Math.min(4, Math.max(2, Number(n))))} ${t.trim()}\n\n`);
	s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, t: string) => `\n\n${stripHtml(t).split('\n').map((l) => `> ${l}`).join('\n')}\n\n`);
	s = s.replace(/<(ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, kind: string, t: string) => {
		let n = 0;
		const items = [...t.matchAll(/<li\b[^>]*>([\s\S]*?)(?=<li\b|$)/gi)].map((li) => li[1].replace(/<\/li>/gi, '').trim());
		return `\n\n${items.map((it) => `${kind.toLowerCase() === 'ol' ? `${++n}.` : '-'} ${stripHtml(it).replace(/\n+/g, ' ')}`).join('\n')}\n\n`;
	});
	s = s.replace(/<hr\b[^>]*>/gi, '\n\n---\n\n');
	s = s.replace(/<\/?(p|div|section|article|header|footer|table|tbody|thead)\b[^>]*>/gi, '\n\n').replace(/<\/(tr|li)>/gi, '\n');
	s = decodeEntities(s.replace(/<[^>]+>/g, ''));
	return s
		.split('\n')
		.map((l) => l.replace(/[ \t]+$/g, ''))
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Spreadsheet formula text ("=SUM(A1)", "+cmd|"): imported as plain text, flagged so nobody is surprised. */
export function looksLikeFormula(s: string): boolean {
	return /^[=+@]/.test(s.trim()) || (/^-/.test(s.trim()) && !/^-?\d/.test(s.trim()) && /[(!|]/.test(s));
}
