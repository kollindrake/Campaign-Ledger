// Delimited text (CSV, TSV, semicolon and pipe separated) for the Data Import
// tool. RFC 4180 rules: fields may be quoted, a quote inside a quoted field is
// doubled, and a quoted field may run over several lines. The parser is
// incremental (push chunks, then end) so a large file is read in slices
// without holding a second copy of it, and it never throws: problems become
// warnings.

export const DELIMITERS = [',', ';', '\t', '|'] as const;
export type Delimiter = (typeof DELIMITERS)[number];

export const DELIMITER_LABEL: Record<Delimiter, string> = { ',': 'Comma', ';': 'Semicolon', '\t': 'Tab', '|': 'Pipe' };

export class CsvParser {
	rows: string[][] = [];
	/** a quote was left open at the end of the file */
	unclosed = false;
	/** quotes in the middle of an unquoted field (kept as text) */
	strayQuotes = 0;
	private field = '';
	private row: string[] = [];
	private quoted = false;
	/** the field started with a quote (so a closing quote is meaningful) */
	private inQuotes = false;
	/** the last character was a closing quote candidate inside a quoted field */
	private quotePending = false;
	/** the last character was \r (a following \n belongs to it) */
	private cr = false;
	private fieldStarted = false;

	constructor(private delimiter: string) {}

	push(chunk: string) {
		const d = this.delimiter;
		for (let i = 0; i < chunk.length; i++) {
			const ch = chunk[i];
			if (this.cr) {
				this.cr = false;
				if (ch === '\n') continue;
			}
			if (this.inQuotes) {
				if (this.quotePending) {
					this.quotePending = false;
					if (ch === '"') {
						this.field += '"';
						continue;
					}
					// the quote closed the field; fall through to handle ch outside quotes
					this.inQuotes = false;
				} else if (ch === '"') {
					this.quotePending = true;
					continue;
				} else {
					this.field += ch;
					continue;
				}
			}
			if (ch === d) {
				this.endField();
			} else if (ch === '\n' || ch === '\r') {
				this.endField();
				this.endRow();
				if (ch === '\r') this.cr = true;
			} else if (ch === '"' && !this.fieldStarted) {
				this.inQuotes = true;
				this.quoted = true;
				this.fieldStarted = true;
			} else {
				if (ch === '"') this.strayQuotes++;
				this.field += ch;
				this.fieldStarted = true;
			}
		}
	}

	private endField() {
		this.row.push(this.field);
		this.field = '';
		this.quoted = false;
		this.fieldStarted = false;
	}

	private endRow() {
		// a blank line is skipped (one empty unquoted field)
		if (!(this.row.length === 1 && this.row[0] === '')) this.rows.push(this.row);
		this.row = [];
	}

	end(): string[][] {
		if (this.inQuotes && !this.quotePending) this.unclosed = true;
		this.inQuotes = false;
		this.quotePending = false;
		if (this.fieldStarted || this.field !== '' || this.row.length) {
			this.endField();
			this.endRow();
		}
		return this.rows;
	}
}

export function parseDelimited(text: string, delimiter: string): { rows: string[][]; unclosed: boolean; strayQuotes: number } {
	const p = new CsvParser(delimiter);
	p.push(text);
	const rows = p.end();
	return { rows, unclosed: p.unclosed, strayQuotes: p.strayQuotes };
}

/**
 * The likeliest delimiter of a sample (the start of the file): the one that
 * splits most of the first lines into the same number (more than one) of
 * fields. Quotes are respected, so commas inside quoted text don't count.
 */
export function detectDelimiter(sample: string, preferTab = false): Delimiter {
	// whole lines only: cut at the last line break
	const cut = sample.length > 64_000 ? sample.slice(0, sample.lastIndexOf('\n', 64_000) + 1 || 64_000) : sample;
	let best: Delimiter = preferTab ? '\t' : ',';
	let bestScore = -1;
	for (const d of DELIMITERS) {
		const { rows } = parseDelimited(cut, d);
		const lines = rows.slice(0, 50);
		if (!lines.length) continue;
		const counts = new Map<number, number>();
		for (const r of lines) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
		let mode = 1;
		let modeN = 0;
		for (const [len, n] of counts) if (n > modeN || (n === modeN && len > mode)) ((mode = len), (modeN = n));
		if (mode < 2) continue;
		// consistency first, then more columns; a tab wins ties in a .tsv file
		const score = (modeN / lines.length) * 1000 + Math.min(mode, 50) + (preferTab && d === '\t' ? 0.5 : 0);
		if (score > bestScore) ((bestScore = score), (best = d));
	}
	return best;
}

// ---------- writing ----------

/**
 * One CSV field. Text that a spreadsheet would run as a formula (starting
 * with = + - @, a tab or a carriage return) is prefixed with an apostrophe,
 * so opening a downloaded file never executes anything (OWASP "CSV injection").
 * Plain negative numbers are left alone.
 */
export function csvField(value: unknown, delimiter = ','): string {
	let s = value === null || value === undefined ? '' : String(value);
	if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
	return /["\r\n]/.test(s) || s.includes(delimiter) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][], delimiter = ','): string {
	// a BOM so spreadsheet programs read the file as UTF-8
	return '﻿' + rows.map((r) => r.map((v) => csvField(v, delimiter)).join(delimiter)).join('\r\n') + '\r\n';
}
