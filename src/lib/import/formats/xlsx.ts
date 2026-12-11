import { readZipEntry, zipEntries, ZipError, type ZipLimits, DEFAULT_ZIP_LIMITS } from './zip';

// Excel workbooks (.xlsx, Office Open XML) for the Data Import tool. A
// workbook is a ZIP archive of XML parts; this reads the sheet list, the
// shared strings, the number formats (to recognise dates) and one sheet's
// cells. Formulas are read as the value Excel last calculated and are never
// evaluated. No DOM is needed, so it runs in a Web Worker.

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function xmlText(s: string): string {
	return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
		if (e[0] === '#') {
			const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
			return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
		}
		return ENTITY[e] ?? m;
	});
}

const attr = (tag: string, name: string) => {
	const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
	return m ? xmlText(m[1]) : null;
};

/** The text of every <t> in a run of rich text, without phonetic hints. */
function richText(xml: string): string {
	return [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map((m) => xmlText(m[1] ?? '')).join('');
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

function dateStyles(stylesXml: string | null): Set<number> {
	const out = new Set<number>();
	if (!stylesXml) return out;
	const custom = new Map<number, string>();
	for (const m of stylesXml.matchAll(/<numFmt\b[^>]*>/g)) {
		const id = Number(attr(m[0], 'numFmtId'));
		const code = attr(m[0], 'formatCode') ?? '';
		custom.set(id, code);
	}
	const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1] ?? '';
	let i = 0;
	for (const m of xfs.matchAll(/<xf\b[^>]*\/?>/g)) {
		const id = Number(attr(m[0], 'numFmtId') ?? 0);
		const code = (custom.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
		if (BUILTIN_DATE_FORMATS.has(id) || (custom.has(id) && /[dmy]/i.test(code) && !/^[#0.,%\s]*$/.test(code))) out.add(i);
		i++;
	}
	return out;
}

/** Excel's day number (1900 system) as an ISO date, with the time when there is one. */
export function excelDate(serial: number, date1904 = false): string {
	const ms = Math.round((serial - (date1904 ? -1462 : 0) - 25569) * 86_400_000);
	const d = new Date(ms);
	if (Number.isNaN(d.getTime())) return String(serial);
	const iso = d.toISOString();
	return serial % 1 === 0 ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' ');
}

function colIndex(ref: string): number {
	let n = 0;
	for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
	return n - 1;
}

export interface Workbook {
	sheets: string[];
	/** rows of one sheet (by name) */
	read(sheet: string): Promise<{ rows: string[][]; formulas: number }>;
}

export async function openWorkbook(bytes: Uint8Array, limits: ZipLimits = DEFAULT_ZIP_LIMITS): Promise<Workbook> {
	const entries = zipEntries(bytes, limits);
	const byName = new Map(entries.map((e) => [e.name.toLowerCase(), e]));
	const text = async (name: string) => {
		const e = byName.get(name.toLowerCase());
		return e ? new TextDecoder().decode(await readZipEntry(bytes, e, limits)) : null;
	};
	const workbook = await text('xl/workbook.xml');
	if (!workbook) throw new ZipError('This is not an Excel workbook (.xlsx). Older .xls files need to be saved as .xlsx or CSV first.');
	const rels = (await text('xl/_rels/workbook.xml.rels')) ?? '';
	const target = new Map<string, string>();
	for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
		const id = attr(m[0], 'Id');
		const t = attr(m[0], 'Target');
		if (id && t) target.set(id, t.startsWith('/') ? t.slice(1) : `xl/${t}`.replace(/\/\.\//g, '/'));
	}
	const sheetParts = new Map<string, string>();
	for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
		const name = attr(m[0], 'name') ?? `Sheet ${sheetParts.size + 1}`;
		const rid = attr(m[0], 'r:id');
		const state = attr(m[0], 'state');
		if (state === 'hidden' || state === 'veryHidden') continue;
		sheetParts.set(name, (rid && target.get(rid)) || `xl/worksheets/sheet${sheetParts.size + 1}.xml`);
	}
	const date1904 = /<workbookPr\b[^>]*date1904="(1|true)"/.test(workbook);
	const sharedXml = await text('xl/sharedStrings.xml');
	const shared = sharedXml ? [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => richText(m[1] ?? '')) : [];
	const dates = dateStyles(await text('xl/styles.xml'));

	return {
		sheets: [...sheetParts.keys()],
		async read(sheet) {
			const part = sheetParts.get(sheet);
			const xml = part ? await text(part) : null;
			if (!xml) throw new ZipError(`The worksheet “${sheet}” could not be found.`);
			const rows: string[][] = [];
			let formulas = 0;
			for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
				const rAttr = attr(`<row${rm[1] ?? rm[3]}>`, 'r');
				const rowIndex = rAttr ? Number(rAttr) - 1 : rows.length;
				const row: string[] = [];
				for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
					const tag = `<c${cm[1]}>`;
					const inner = cm[2] ?? '';
					const ref = attr(tag, 'r');
					const col = ref ? colIndex(ref) : row.length;
					if (col > 16_383) continue;
					const t = attr(tag, 't');
					const s = Number(attr(tag, 's') ?? -1);
					const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
					if (/<f[\s>]/.test(inner)) formulas++;
					let value = '';
					if (t === 's') value = shared[Number(v)] ?? '';
					else if (t === 'inlineStr') value = richText(inner);
					else if (t === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
					else if (t === 'e') value = '';
					else if (t === 'str') value = xmlText(v ?? '');
					else if (v !== undefined) {
						const num = Number(v);
						value = dates.has(s) && Number.isFinite(num) ? excelDate(num, date1904) : xmlText(v);
					}
					while (row.length < col) row.push('');
					row[col] = value;
				}
				while (rows.length < rowIndex) rows.push([]);
				rows[rowIndex] = row;
			}
			// drop empty rows at the end and rows that are entirely blank
			return { rows: rows.filter((r) => r && r.some((c) => c !== '')), formulas };
		}
	};
}
