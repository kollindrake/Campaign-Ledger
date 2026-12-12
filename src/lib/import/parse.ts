import { parse as parseYaml, parseAllDocuments } from 'yaml';
import { CsvParser, detectDelimiter, DELIMITERS, type Delimiter } from './formats/csv';
import { tableFromDocument, type Json } from './formats/records';
import { notesTable } from './formats/markdown';
import { isZip, readZipEntry, zipEntries, ZipError, type ZipLimits, DEFAULT_ZIP_LIMITS } from './formats/zip';
import { openWorkbook } from './formats/xlsx';

// One entry point for every import format: bytes in, a table of text out
// (column names and rows), with what was detected and any warnings. Each
// format lives in ./formats; adding one is a reader there plus a case here.
// Runs in the import Web Worker (see ./worker) and in tests.

export type ImportFormat = 'csv' | 'tsv' | 'json' | 'yaml' | 'markdown' | 'xlsx' | 'zip';

export const FORMAT_LABEL: Record<ImportFormat, string> = {
	csv: 'CSV',
	tsv: 'TSV',
	json: 'JSON',
	yaml: 'YAML',
	markdown: 'Markdown',
	xlsx: 'Excel workbook',
	zip: 'ZIP archive'
};

export const ACCEPT = '.csv,.tsv,.tab,.txt,.json,.yaml,.yml,.md,.markdown,.xlsx,.zip';

export const ENCODINGS = [
	{ value: 'auto', label: 'Detect automatically' },
	{ value: 'utf-8', label: 'UTF-8' },
	{ value: 'utf-16le', label: 'UTF-16 (little endian)' },
	{ value: 'utf-16be', label: 'UTF-16 (big endian)' },
	{ value: 'windows-1252', label: 'Windows-1252 (Western)' },
	{ value: 'iso-8859-1', label: 'ISO-8859-1 (Latin-1)' },
	{ value: 'macintosh', label: 'Mac OS Roman' }
] as const;

export interface ParseOptions {
	encoding?: string;
	delimiter?: 'auto' | Delimiter;
	/** first row holds the column names (tables only) */
	hasHeader?: boolean;
	/** worksheet of an Excel workbook */
	sheet?: string;
	/** file inside a ZIP archive, or '*' for every Markdown note together */
	entry?: string;
	/** which list of records in a JSON or YAML document */
	jsonPath?: string;
}

export interface ParseLimits {
	maxRecords: number;
	maxColumns: number;
	zip: ZipLimits;
}

export const DEFAULT_PARSE_LIMITS: ParseLimits = { maxRecords: 50_000, maxColumns: 500, zip: DEFAULT_ZIP_LIMITS };

export interface ParseMeta {
	fileName: string;
	size: number;
	format: ImportFormat;
	/** the format of the file read from inside a ZIP archive */
	innerFormat: ImportFormat | null;
	encoding: string;
	delimiter: Delimiter | null;
	hasHeader: boolean;
	/** the first-row-is-header switch applies */
	tabular: boolean;
	sheets: string[];
	sheet: string | null;
	entries: string[];
	entry: string | null;
	lists: { path: string; count: number }[];
	jsonPath: string | null;
	warnings: string[];
}

export interface ParseResult {
	columns: string[];
	rows: string[][];
	meta: ParseMeta;
}

export class ImportParseError extends Error {}

export function formatOf(fileName: string, bytes?: Uint8Array): ImportFormat | null {
	const ext = fileName.toLowerCase().split('.').pop() ?? '';
	if (ext === 'xlsx' || ext === 'xlsm') return 'xlsx';
	if (ext === 'zip') return 'zip';
	if (ext === 'csv' || ext === 'txt') return 'csv';
	if (ext === 'tsv' || ext === 'tab') return 'tsv';
	if (ext === 'json') return 'json';
	if (ext === 'yaml' || ext === 'yml') return 'yaml';
	if (ext === 'md' || ext === 'markdown') return 'markdown';
	if (ext === 'xls') throw new ImportParseError('Older Excel files (.xls) are not supported. Save the sheet as .xlsx or CSV and try again.');
	if (bytes && isZip(bytes)) return 'zip';
	return null;
}

// ---------- text encoding ----------

export function detectEncoding(bytes: Uint8Array): { encoding: string; bom: number; warning: string | null } {
	if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { encoding: 'utf-8', bom: 3, warning: null };
	if (bytes[0] === 0xff && bytes[1] === 0xfe) return { encoding: 'utf-16le', bom: 2, warning: null };
	if (bytes[0] === 0xfe && bytes[1] === 0xff) return { encoding: 'utf-16be', bom: 2, warning: null };
	try {
		new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		return { encoding: 'utf-8', bom: 0, warning: null };
	} catch {
		return { encoding: 'windows-1252', bom: 0, warning: 'The file is not valid UTF-8, so it was read as Windows-1252. Pick another encoding if letters look wrong.' };
	}
}

function decoder(encoding: string): TextDecoder {
	try {
		return new TextDecoder(encoding);
	} catch {
		throw new ImportParseError(`The “${encoding}” encoding is not supported by this browser.`);
	}
}

function decodeAll(bytes: Uint8Array, options: ParseOptions, warnings: string[]): { text: string; encoding: string } {
	const det = detectEncoding(bytes);
	const encoding = options.encoding && options.encoding !== 'auto' ? options.encoding : det.encoding;
	if ((!options.encoding || options.encoding === 'auto') && det.warning) warnings.push(det.warning);
	const bom = encoding === det.encoding ? det.bom : 0;
	const text = decoder(encoding).decode(bytes.subarray(bom));
	if (text.includes('�') && encoding.startsWith('utf')) warnings.push('Some characters could not be read in this encoding and show as �. Try another encoding.');
	return { text: text.replace(/^﻿/, ''), encoding };
}

// ---------- tables ----------

/** Column names from a header row: blanks get a name, repeats get a number. */
export function headerNames(raw: string[]): { names: string[]; renamed: number } {
	const seen = new Map<string, number>();
	let renamed = 0;
	const names = raw.map((h, i) => {
		let name = h.replace(/\s+/g, ' ').trim() || `Column ${i + 1}`;
		const key = name.toLocaleLowerCase();
		const n = seen.get(key) ?? 0;
		seen.set(key, n + 1);
		if (n) {
			name = `${name} (${n + 1})`;
			renamed++;
		}
		return name;
	});
	return { names, renamed };
}

function finishTable(raw: string[][], hasHeader: boolean, limits: ParseLimits, warnings: string[]): { columns: string[]; rows: string[][] } {
	const width = Math.min(
		raw.reduce((m, r) => Math.max(m, r.length), 0),
		limits.maxColumns
	);
	if (raw.some((r) => r.length > limits.maxColumns)) warnings.push(`Only the first ${limits.maxColumns} columns were read.`);
	let columns: string[];
	let body: string[][];
	if (hasHeader && raw.length) {
		const h = headerNames([...raw[0], ...new Array(Math.max(0, width - raw[0].length)).fill('')].slice(0, width));
		columns = h.names;
		if (h.renamed) warnings.push(`${h.renamed} column name${h.renamed === 1 ? ' was' : 's were'} repeated and got a number.`);
		body = raw.slice(1);
	} else {
		columns = Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
		body = raw;
	}
	let ragged = 0;
	const rows = body.map((r) => {
		if (r.length !== width) ragged++;
		return r.length === width ? r : [...r.slice(0, width), ...new Array(Math.max(0, width - r.length)).fill('')];
	});
	if (ragged) warnings.push(`${ragged.toLocaleString('en')} row${ragged === 1 ? ' has' : 's have'} a different number of fields than the header; missing fields were left empty.`);
	return capRows(columns, rows, limits, warnings);
}

function capRows(columns: string[], rows: string[][], limits: ParseLimits, warnings: string[]) {
	if (rows.length > limits.maxRecords) {
		warnings.push(`The file has ${rows.length.toLocaleString('en')} records; only the first ${limits.maxRecords.toLocaleString('en')} were read. Split the file to import the rest.`);
		rows = rows.slice(0, limits.maxRecords);
	}
	return { columns, rows };
}

async function delimited(
	bytes: Uint8Array,
	format: 'csv' | 'tsv',
	options: ParseOptions,
	limits: ParseLimits,
	warnings: string[],
	onProgress?: (f: number) => void
): Promise<{ columns: string[]; rows: string[][]; encoding: string; delimiter: Delimiter }> {
	const det = detectEncoding(bytes);
	const encoding = options.encoding && options.encoding !== 'auto' ? options.encoding : det.encoding;
	if ((!options.encoding || options.encoding === 'auto') && det.warning) warnings.push(det.warning);
	const dec = decoder(encoding);
	let pos = encoding === det.encoding ? det.bom : 0;
	const sample = dec.decode(bytes.subarray(pos, pos + 65_536)).replace(/^﻿/, '');
	const delimiter = options.delimiter && options.delimiter !== 'auto' && (DELIMITERS as readonly string[]).includes(options.delimiter) ? options.delimiter : detectDelimiter(sample, format === 'tsv');
	// read in slices: the parser keeps its state between them
	const parser = new CsvParser(delimiter);
	const stream = decoder(encoding);
	const SLICE = 1 << 20;
	let first = true;
	let bad = false;
	while (pos < bytes.length) {
		const end = Math.min(bytes.length, pos + SLICE);
		let chunk = stream.decode(bytes.subarray(pos, end), { stream: end < bytes.length });
		if (first) chunk = chunk.replace(/^﻿/, '');
		first = false;
		if (!bad && chunk.includes('�') && encoding.startsWith('utf')) bad = true;
		parser.push(chunk);
		pos = end;
		onProgress?.(pos / bytes.length);
		if (parser.rows.length > limits.maxRecords + 1) break;
	}
	const raw = parser.end();
	if (bad) warnings.push('Some characters could not be read in this encoding and show as �. Try another encoding.');
	if (parser.unclosed) warnings.push('A quoted field is never closed: everything after its opening quote was read as one value. Check the last record.');
	if (parser.strayQuotes) warnings.push(`${parser.strayQuotes.toLocaleString('en')} quote mark${parser.strayQuotes === 1 ? '' : 's'} appear inside unquoted fields and were kept as text.`);
	return { ...finishTable(raw, options.hasHeader !== false, limits, warnings), encoding, delimiter };
}

function structured(text: string, format: 'json' | 'yaml', options: ParseOptions, limits: ParseLimits, warnings: string[]) {
	let doc: Json;
	if (format === 'json') {
		try {
			doc = JSON.parse(text) as Json;
		} catch (e) {
			// JSON Lines: one record per line
			const lines = text.split(/\r?\n/).filter((l) => l.trim());
			try {
				doc = lines.map((l) => JSON.parse(l) as Json);
				warnings.push('Read as JSON Lines (one record per line).');
			} catch {
				throw new ImportParseError(`This is not valid JSON: ${(e as Error).message}`);
			}
		}
	} else {
		try {
			const docs = parseAllDocuments(text);
			const errs = (Array.isArray(docs) ? docs : [docs]).flatMap((d) => d.errors);
			if (errs.length) throw errs[0];
			const values = (Array.isArray(docs) ? docs : [docs]).map((d) => d.toJS({ maxAliasCount: 100 }) as Json);
			doc = values.length === 1 ? values[0] : values;
			if (values.length > 1) warnings.push(`${values.length} YAML documents were read as one record each.`);
		} catch (e) {
			// fall back to the single-document parser for a clearer message
			try {
				doc = parseYaml(text, { maxAliasCount: 100 }) as Json;
			} catch {
				throw new ImportParseError(`This is not valid YAML: ${(e as Error).message.split('\n')[0]}`);
			}
		}
	}
	const t = tableFromDocument(doc, options.jsonPath);
	warnings.push(...t.warnings);
	if (t.columns.length > limits.maxColumns) {
		warnings.push(`The records have ${t.columns.length} fields; only the first ${limits.maxColumns} were read.`);
		t.columns = t.columns.slice(0, limits.maxColumns);
		t.rows = t.rows.map((r) => r.slice(0, limits.maxColumns));
	}
	const capped = capRows(t.columns, t.rows, limits, warnings);
	return { ...capped, lists: t.lists, jsonPath: t.path };
}

const SUPPORTED_IN_ZIP = /\.(csv|tsv|tab|txt|json|ya?ml|md|markdown|xlsx)$/i;

/** Read a file into a table. Throws ImportParseError for files that can't be read at all. */
export async function parseFile(bytes: Uint8Array, fileName: string, options: ParseOptions = {}, limits: ParseLimits = DEFAULT_PARSE_LIMITS, onProgress?: (f: number) => void): Promise<ParseResult> {
	const format = formatOf(fileName, bytes);
	if (!format) throw new ImportParseError('This kind of file is not supported. Use CSV, TSV, JSON, YAML, Markdown, Excel (.xlsx) or a ZIP archive of them.');
	if (!bytes.length) throw new ImportParseError('The file is empty.');
	const warnings: string[] = [];
	const meta: ParseMeta = {
		fileName,
		size: bytes.length,
		format,
		innerFormat: null,
		encoding: 'utf-8',
		delimiter: null,
		hasHeader: options.hasHeader !== false,
		tabular: false,
		sheets: [],
		sheet: null,
		entries: [],
		entry: null,
		lists: [],
		jsonPath: null,
		warnings
	};
	try {
		const inner = await readAs(bytes, format, fileName, options, limits, meta, onProgress);
		onProgress?.(1);
		if (!inner.rows.length) warnings.push('No records were found.');
		return { columns: inner.columns, rows: inner.rows, meta };
	} catch (e) {
		if (e instanceof ImportParseError) throw e;
		if (e instanceof ZipError) throw new ImportParseError(e.message);
		throw new ImportParseError(`The file could not be read: ${(e as Error).message}`);
	}
}

async function readAs(
	bytes: Uint8Array,
	format: ImportFormat,
	fileName: string,
	options: ParseOptions,
	limits: ParseLimits,
	meta: ParseMeta,
	onProgress?: (f: number) => void
): Promise<{ columns: string[]; rows: string[][] }> {
	const warnings = meta.warnings;
	switch (format) {
		case 'csv':
		case 'tsv': {
			const r = await delimited(bytes, format, options, limits, warnings, onProgress);
			meta.encoding = r.encoding;
			meta.delimiter = r.delimiter;
			meta.tabular = true;
			return r;
		}
		case 'json':
		case 'yaml': {
			const { text, encoding } = decodeAll(bytes, options, warnings);
			meta.encoding = encoding;
			const r = structured(text, format, options, limits, warnings);
			meta.lists = r.lists;
			meta.jsonPath = r.jsonPath;
			return r;
		}
		case 'markdown': {
			const { text, encoding } = decodeAll(bytes, options, warnings);
			meta.encoding = encoding;
			const r = notesTable([{ path: fileName, text }]);
			warnings.push(...r.warnings);
			return r;
		}
		case 'xlsx': {
			const wb = await openWorkbook(bytes, limits.zip);
			meta.sheets = wb.sheets;
			if (!wb.sheets.length) throw new ImportParseError('The workbook has no visible worksheets.');
			const sheet = options.sheet && wb.sheets.includes(options.sheet) ? options.sheet : wb.sheets[0];
			meta.sheet = sheet;
			meta.encoding = 'utf-8';
			meta.tabular = true;
			const { rows, formulas } = await wb.read(sheet);
			if (formulas) warnings.push(`${formulas.toLocaleString('en')} cell${formulas === 1 ? ' has a formula' : 's have formulas'}: the values Excel last calculated were read, and formulas were not run.`);
			return finishTable(rows, options.hasHeader !== false, limits, warnings);
		}
		case 'zip': {
			const entries = zipEntries(bytes, limits.zip).filter((e) => SUPPORTED_IN_ZIP.test(e.name) && !/(^|\/)(__MACOSX|\.)/.test(e.name));
			if (!entries.length) throw new ImportParseError('The archive has no files that can be imported (CSV, TSV, JSON, YAML, Markdown or Excel).');
			const notes = entries.filter((e) => /\.(md|markdown)$/i.test(e.name));
			meta.entries = [...(notes.length > 1 ? ['*'] : []), ...entries.map((e) => e.name)];
			const chosen = options.entry && meta.entries.includes(options.entry) ? options.entry : meta.entries[0];
			meta.entry = chosen;
			if (chosen === '*') {
				meta.innerFormat = 'markdown';
				const files: { path: string; text: string }[] = [];
				let i = 0;
				for (const e of notes) {
					const b = await readZipEntry(bytes, e, limits.zip);
					files.push({ path: e.name, text: decodeAll(b, options, []).text });
					onProgress?.(++i / notes.length);
				}
				meta.encoding = options.encoding && options.encoding !== 'auto' ? options.encoding : 'utf-8';
				const r = notesTable(files);
				warnings.push(...r.warnings);
				return capRows(r.columns, r.rows, limits, warnings);
			}
			const e = entries.find((x) => x.name === chosen)!;
			const inner = formatOf(e.name)!;
			meta.innerFormat = inner;
			return readAs(await readZipEntry(bytes, e, limits.zip), inner, e.name, options, limits, meta, onProgress);
		}
	}
}
