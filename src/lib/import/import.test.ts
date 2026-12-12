import { describe, expect, it } from 'vitest';
import { CsvParser, csvField, detectDelimiter, parseDelimited, toCsv } from './formats/csv';
import { flatten, tableFromDocument } from './formats/records';
import { notesTable, parseNote } from './formats/markdown';
import { makeZip, readZipEntry, zipEntries, ZipError } from './formats/zip';
import { excelDate } from './formats/xlsx';
import { DEFAULT_PARSE_LIMITS, detectEncoding, headerNames, ImportParseError, parseFile } from './parse';
import { adaptMapping, autoMap, mapRow, presetFit, readMapping, unmappedRequired } from './mapping';
import {
	directorySegments,
	htmlToMarkdown,
	looksLikeFormula,
	NameIndex,
	normName,
	parseRelations,
	parseVisibility,
	parseWorldDate,
	similarity,
	splitTags,
	standardDate,
	standardNumber,
	stripHtml
} from './values';
import type { ImportContext, ImportDestination, ImportField } from './schema';
import { defaultOptions, draftRecords } from './records';
import { Checker, plannedAction, statusOf } from './validate';
import { finalize } from './finalize';
import { cleanupPreview, applyCleanup, CLEANUP_OPS } from './cleanup';
import { templateFor } from './templates';

const enc = (s: string) => new TextEncoder().encode(s);

describe('CSV', () => {
	it('reads quoted fields, doubled quotes, multiline descriptions and special characters', () => {
		const text = 'Name,Description,Tags\r\n"New Vegas","Independent settlement\nwith ""casinos""","Settlement,Trade"\r\nÆrøskøbing,Ünïcödé — ✓ 🐉,\r\n';
		const { rows, unclosed } = parseDelimited(text, ',');
		expect(unclosed).toBe(false);
		expect(rows).toEqual([
			['Name', 'Description', 'Tags'],
			['New Vegas', 'Independent settlement\nwith "casinos"', 'Settlement,Trade'],
			['Ærøskøbing', 'Ünïcödé — ✓ 🐉', '']
		]);
	});

	it('keeps state across chunks split anywhere (streaming)', () => {
		const text = 'a,b\n"x\n""y""",z\r\n1,2\n';
		for (let cut = 1; cut < text.length; cut++) {
			const p = new CsvParser(',');
			p.push(text.slice(0, cut));
			p.push(text.slice(cut));
			expect(p.end()).toEqual([
				['a', 'b'],
				['x\n"y"', 'z'],
				['1', '2']
			]);
		}
	});

	it('detects the delimiter, ignoring delimiters inside quotes', () => {
		expect(detectDelimiter('a;b;c\n1;"2,5";3\n4;5;6\n')).toBe(';');
		expect(detectDelimiter('a\tb\n1\t2\n')).toBe('\t');
		expect(detectDelimiter('a|b|c\n1|2|3\n')).toBe('|');
		expect(detectDelimiter('Name,Note\n"A, B","x;y"\n')).toBe(',');
	});

	it('flags an unclosed quote instead of failing', () => {
		const r = parseDelimited('a,b\n"open,1\n2,3\n', ',');
		expect(r.unclosed).toBe(true);
	});

	it('neutralises spreadsheet formulas when writing', () => {
		expect(csvField('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
		expect(csvField('+cmd')).toBe("'+cmd");
		expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
		expect(csvField('-12.5')).toBe('-12.5');
		expect(csvField('a,b')).toBe('"a,b"');
		expect(toCsv([['x']]).startsWith('﻿')).toBe(true);
	});
});

describe('parseFile', () => {
	it('reads a CSV file with a BOM and reports what it detected', async () => {
		const r = await parseFile(enc('﻿Name;Visibility\nA;GM\nB;Players\n'), 'list.csv');
		expect(r.columns).toEqual(['Name', 'Visibility']);
		expect(r.rows).toEqual([
			['A', 'GM'],
			['B', 'Players']
		]);
		expect(r.meta).toMatchObject({ format: 'csv', encoding: 'utf-8', delimiter: ';', hasHeader: true, tabular: true });
	});

	it('falls back to Windows-1252 for invalid UTF-8 and says so', async () => {
		const bytes = new Uint8Array([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x43, 0x61, 0x66, 0xe9, 0x0a]); // "Name\nCafé" in 1252
		expect(detectEncoding(bytes).encoding).toBe('windows-1252');
		const r = await parseFile(bytes, 'x.csv');
		expect(r.rows[0][0]).toBe('Café');
		expect(r.meta.warnings.join(' ')).toMatch(/Windows-1252/);
	});

	it('reads without a header row, and pads ragged rows', async () => {
		const r = await parseFile(enc('A,1\nB\n'), 'x.csv', { hasHeader: false });
		expect(r.columns).toEqual(['Column 1', 'Column 2']);
		expect(r.rows).toEqual([
			['A', '1'],
			['B', '']
		]);
		expect(r.meta.warnings.join(' ')).toMatch(/different number of fields/);
	});

	it('names blank and repeated headers', () => {
		expect(headerNames(['Name', '', 'name', 'Tags']).names).toEqual(['Name', 'Column 2', 'name (2)', 'Tags']);
	});

	it('reads TSV', async () => {
		const r = await parseFile(enc('Name\tTags\nA\tx, y\n'), 'x.tsv');
		expect(r.meta.delimiter).toBe('\t');
		expect(r.rows).toEqual([['A', 'x, y']]);
	});

	it('reads JSON arrays, nested objects and wrapped lists', async () => {
		const doc = { entries: [{ title: 'A', meta: { hp: 10, tags: ['x', 'y'] } }, { title: 'B', meta: { hp: 3 } }] };
		const r = await parseFile(enc(JSON.stringify(doc)), 'x.json');
		expect(r.columns).toEqual(['title', 'meta.hp', 'meta.tags']);
		expect(r.rows).toEqual([
			['A', '10', 'x, y'],
			['B', '3', '']
		]);
		expect(r.meta.jsonPath).toBe('entries');
	});

	it('reads JSON Lines and refuses broken JSON with a clear message', async () => {
		const r = await parseFile(enc('{"name":"A"}\n{"name":"B"}\n'), 'x.json');
		expect(r.rows).toEqual([['A'], ['B']]);
		await expect(parseFile(enc('{"name": '), 'x.json')).rejects.toThrow(ImportParseError);
	});

	it('reads YAML lists and keyed maps', async () => {
		const r = await parseFile(enc('- name: A\n  tags: [x]\n- name: B\n'), 'x.yaml');
		expect(r.rows).toEqual([
			['A', 'x'],
			['B', '']
		]);
		const m = await parseFile(enc('ann:\n  role: PC\nbob:\n  role: NPC\n'), 'x.yml');
		expect(m.columns).toEqual(['_key', 'role']);
		expect(m.rows[1]).toEqual(['bob', 'NPC']);
	});

	it('reads Markdown notes with front matter, and pipe tables', async () => {
		const r = await parseFile(enc('---\ntitle: Old Mill\ntags: [ruin]\nregion: North\n---\nThe mill is #haunted.\n'), 'Old Mill.md');
		expect(r.columns).toEqual(['title', 'region', 'content', 'tags', 'folder', 'file']);
		expect(r.rows[0].slice(0, 4)).toEqual(['Old Mill', 'North', 'The mill is #haunted.', 'ruin, haunted']);
		const t = await parseFile(enc('| Name | Kind |\n|---|---|\n| A | Location |\n'), 'table.md');
		expect(t.rows).toEqual([['A', 'Location']]);
	});

	it('reads an Obsidian vault in a ZIP archive (folder becomes a column)', async () => {
		const zip = makeZip([
			{ name: 'Vault/Places/Mill.md', data: '# Mill\nOld.' },
			{ name: 'Vault/People/Ann.md', data: '---\naliases: [A]\n---\nKnows [[Mill]].' },
			{ name: '__MACOSX/._x.md', data: 'junk' }
		]);
		const r = await parseFile(zip, 'vault.zip');
		expect(r.meta.entries[0]).toBe('*');
		expect(r.meta.innerFormat).toBe('markdown');
		const title = r.columns.indexOf('title');
		const folder = r.columns.indexOf('folder');
		expect(r.rows.map((x) => [x[title], x[folder]])).toEqual([
			['Mill', 'Vault/Places'],
			['Ann', 'Vault/People']
		]);
	});

	it('reads one CSV out of a ZIP archive', async () => {
		const zip = makeZip([{ name: 'data/list.csv', data: 'Name\nA\n' }]);
		const r = await parseFile(zip, 'x.zip');
		expect(r.meta.innerFormat).toBe('csv');
		expect(r.rows).toEqual([['A']]);
	});

	it('reads an Excel workbook: shared strings, inline strings, numbers, dates and booleans', async () => {
		const zip = makeZip([
			{ name: '[Content_Types].xml', data: '<Types/>' },
			{ name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="Hidden" sheetId="2" state="hidden" r:id="rId2"/><sheet name="People" sheetId="1" r:id="rId1"/></sheets></workbook>' },
			{ name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>' },
			{ name: 'xl/sharedStrings.xml', data: '<sst><si><t>Name</t></si><si><t>Born</t></si><si><r><t>Ann </t></r><r><t>&amp; Co</t></r></si></sst>' },
			{ name: 'xl/styles.xml', data: '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>' },
			{
				name: 'xl/worksheets/sheet1.xml',
				data: '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Alive</t></is></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="1"><v>45000</v></c><c r="C2" t="b"><v>1</v></c><c r="D2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>'
			}
		]);
		const r = await parseFile(zip, 'people.xlsx');
		expect(r.meta.sheets).toEqual(['People']);
		expect(r.columns).toEqual(['Name', 'Born', 'Alive', 'Column 4']);
		expect(r.rows).toEqual([['Ann & Co', '2023-03-15', 'TRUE', '2']]);
		expect(r.meta.warnings.join(' ')).toMatch(/formula/);
		expect(excelDate(45000.5)).toBe('2023-03-15 12:00');
	});

	it('refuses malicious archives: unsafe paths, zip bombs, too many files', async () => {
		expect(() => zipEntries(makeZip([{ name: '../evil.csv', data: 'x' }]))).toThrow(ZipError);
		// an entry claiming a huge expansion
		const bomb = makeZip([{ name: 'a.csv', data: 'x'.repeat(100) }]);
		const v = new DataView(bomb.buffer);
		const cd = bomb.length - 22 - (46 + 5);
		v.setUint32(cd + 24, 60 * 1024 * 1024, true);
		expect(() => zipEntries(bomb)).toThrow(/limit per file/);
		const many = makeZip(Array.from({ length: 30 }, (_, i) => ({ name: `f${i}.csv`, data: 'a' })));
		expect(() => zipEntries(many, { ...DEFAULT_PARSE_LIMITS.zip, maxEntries: 10 })).toThrow(/limit is 10/);
		// a stored entry is never read past what it declared
		const ok = makeZip([{ name: 'a.csv', data: 'abc' }]);
		const e = zipEntries(ok)[0];
		expect(new TextDecoder().decode(await readZipEntry(ok, e))).toBe('abc');
	});

	it('refuses empty files, unknown types and old .xls workbooks', async () => {
		await expect(parseFile(new Uint8Array(), 'x.csv')).rejects.toThrow(/empty/);
		await expect(parseFile(enc('x'), 'x.exe')).rejects.toThrow(/not supported/);
		await expect(parseFile(enc('x'), 'x.xls')).rejects.toThrow(/\.xls/);
	});

	it('caps the number of records', async () => {
		const text = 'n\n' + Array.from({ length: 30 }, (_, i) => `r${i}`).join('\n');
		const r = await parseFile(enc(text), 'x.csv', {}, { ...DEFAULT_PARSE_LIMITS, maxRecords: 10 });
		expect(r.rows.length).toBe(10);
		expect(r.meta.warnings.join(' ')).toMatch(/only the first 10/);
	});
});

describe('records and notes', () => {
	it('flattens nested objects to dotted paths', () => {
		expect(flatten({ a: { b: { c: 1 } }, list: [1, 2], objs: [{ x: 1 }] })).toEqual({ 'a.b.c': '1', list: '1, 2', objs: '[{"x":1}]' });
	});
	it('finds the largest list of records', () => {
		expect(tableFromDocument({ meta: { v: 1 }, items: [{ a: 1 }, { a: 2 }] }).path).toBe('items');
	});
	it('takes the title from the first heading, else the file name', () => {
		expect(parseNote('# Ann\nHello', 'x/Ann B.md').record.title).toBe('Ann');
		expect(parseNote('Hello', 'x/Ann B.md').record.title).toBe('Ann B');
		expect(notesTable([{ path: 'a.md', text: '---\nbad: [\n---\nx' }]).warnings[0]).toMatch(/front matter/);
	});
});

describe('values', () => {
	it('normalizes names and tags', () => {
		expect(normName('  The Brotherhood-of  Steel! ')).toBe('brotherhood of steel');
		expect(normName('Café Noir')).toBe(normName('cafe noir'));
		expect(splitTags('#a, b; c\nd')).toEqual(['a', 'b', 'c', 'd']);
	});
	it('reads visibility words', () => {
		expect(parseVisibility('Players')).toBe('members');
		expect(parseVisibility('GM only')).toBe('gm');
		expect(parseVisibility('Secret')).toBe('gm');
		expect(parseVisibility('maybe')).toBeNull();
	});
	it('standardizes numbers and dates deterministically', () => {
		expect(standardNumber('1,200')).toBe('1200');
		expect(standardNumber('12th')).toBe('12');
		expect(standardNumber('3,5')).toBe('3.5');
		expect(standardNumber('lots')).toBeNull();
		expect(standardDate('2024/3/5')).toEqual({ iso: '2024-03-05', ambiguous: false });
		expect(standardDate('25/12/2024')).toEqual({ iso: '2024-12-25', ambiguous: false });
		expect(standardDate('03/04/2024')).toEqual({ iso: '2024-03-04', ambiguous: true });
		expect(standardDate('03/04/2024', true)!.iso).toBe('2024-04-03');
		expect(standardDate('March 5, 2024')!.iso).toBe('2024-03-05');
		expect(standardDate('31/02/2024')).toBeNull();
	});
	it('reads directory paths, relations and world dates', () => {
		expect(directorySegments('World / Locations > Cities')).toEqual(['Locations', 'Cities']);
		expect(parseRelations('Member of: Brotherhood of Steel; Jane')).toEqual([
			{ type: 'Member of', target: 'Brotherhood of Steel' },
			{ type: null, target: 'Jane' }
		]);
		expect(parseWorldDate('14 Frostfall 1452', [{ name: 'Thaw' }, { name: 'Frostfall' }])).toEqual({ year: 1452, month: 2, day: 14 });
	});
	it('converts HTML to Markdown and drops scripts', () => {
		const md = htmlToMarkdown('<h1>Title</h1><p>Hello <b>bold</b> <a href="javascript:alert(1)">bad</a> <a href="https://x.org">ok</a></p><script>alert(1)</script><ul><li>one</li><li>two</li></ul>');
		expect(md).toBe('## Title\n\nHello **bold** bad [ok](https://x.org)\n\n- one\n- two');
		expect(stripHtml('<p onclick="x()">a &amp; b</p>')).toBe('a & b');
	});
	it('scores similar names and finds them through the index', () => {
		expect(similarity(normName('Brotherhood of Steel'), normName('Brotherhood of Steal'))).toBeGreaterThan(0.72);
		const idx = new NameIndex<string>();
		for (const n of ['New Vegas', 'Old Vegas', 'Goodsprings']) idx.add(normName(n), n);
		expect(idx.similar(normName('New Vegass'))[0].item).toBe('New Vegas');
	});
	it('spots formula text', () => {
		expect(looksLikeFormula('=1+1')).toBe(true);
		expect(looksLikeFormula('-5')).toBe(false);
	});
});

// ---------- mapping, checks and duplicates on a small campaign ----------

const field = (key: string, label: string, type: ImportField['type'], extra: Partial<ImportField> = {}): ImportField => ({ key, label, type, required: false, help: '', aliases: [], example: '', group: 'core', ...extra });
const fields: ImportField[] = [
	field('name', 'Name', 'text', { required: true, aliases: ['title'], max: 120 }),
	field('summary', 'Summary', 'text', { aliases: ['blurb'], max: 400 }),
	field('body', 'Description', 'markdown', { aliases: ['description', 'body', 'notes text'] }),
	field('directory', 'Directory', 'directory', { aliases: ['category'] }),
	field('parentDirectory', 'Parent Directory', 'directory'),
	field('childDirectory', 'Child Directory', 'directory'),
	field('tags', 'Tags', 'tags', { aliases: ['keywords'] }),
	field('visibility', 'Visibility', 'visibility', { aliases: ['access'], accepted: ['GM', 'Players'] }),
	field('image', 'Image', 'image', { aliases: ['picture'] }),
	field('parent', 'Parent Page', 'reference'),
	field('related', 'Related', 'references'),
	field('externalId', 'Source ID', 'id', { aliases: ['key'] }),
	field('id', 'Campaign Ledger ID', 'id'),
	field('affiliation', 'Affiliation', 'reference', { refKinds: ['faction'] }),
	field('role', 'Role', 'choice', { accepted: ['PC', 'Ally', 'NPC'] })
];
const dest: ImportDestination = { key: 'kind:location', label: 'Locations', description: '', icon: 'map-pin', kind: 'location', templateId: null, defaultTags: [], defaultDirectoryId: null, fields };
const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({
	campaign: { id: 'c', slug: 'c', name: 'C' },
	destinations: [dest],
	directories: [
		{ id: 'd-loc', name: 'Locations', parentId: null, path: 'Locations', depth: 0, archived: false, gmOnly: false, children: 1 },
		{ id: 'd-city', name: 'Cities', parentId: 'd-loc', path: 'Locations / Cities', depth: 1, archived: false, gmOnly: false, children: 0 },
		{ id: 'd-old', name: 'Old', parentId: null, path: 'Old', depth: 0, archived: true, gmOnly: false, children: 0 }
	],
	existing: [
		{ id: 'e1', name: 'New Vegas', kind: 'location', directoryId: 'd-loc', externalId: 'nv-1', summary: '', tags: [], visibility: 'gm', updatedAt: 'x' },
		{ id: 'e2', name: 'Goodsprings', kind: 'location', directoryId: null, externalId: null, summary: '', tags: [], visibility: 'gm', updatedAt: 'x' },
		{ id: 'f1', name: 'Brotherhood of Steel', kind: 'faction', directoryId: null, externalId: null, summary: '', tags: [], visibility: 'gm', updatedAt: 'x' }
	],
	calendars: [],
	players: [],
	relationTypes: [{ id: 'rt', name: 'Member of', inverseName: 'Has member' }],
	images: ['abcdef0123456789abcdef0123456789.png'],
	tags: ['Settlement'],
	limits: { maxFileBytes: 1e8, maxRecords: 50000, maxColumns: 500, zipMaxEntries: 2000, zipMaxBytes: 2e8, zipMaxRatio: 200, dirChildMax: 6, dirDepthMax: 32, nameMax: 120, summaryMax: 400, bodyMax: 50000, tagMax: 12, tagLength: 30, batchSize: 500 },
	canCreateDirectories: true,
	...over
});

describe('field mapping', () => {
	it('matches columns by name, alias and case, and leaves the rest ignored', () => {
		const m = autoMap(['TITLE', 'Body', 'Category', 'Keywords', 'Picture', 'Access', 'Random'], fields);
		expect(Object.fromEntries(Object.entries(m.columns).map(([k, v]) => [k, v.field]))).toEqual({
			TITLE: 'name',
			Body: 'body',
			Category: 'directory',
			Keywords: 'tags',
			Picture: 'image',
			Access: 'visibility',
			Random: null
		});
		expect(unmappedRequired(m, fields)).toEqual([]);
	});

	it('matches nested JSON paths by their last part', () => {
		expect(autoMap(['meta.title'], fields).columns['meta.title'].field).toBe('name');
	});

	it('combines columns, splits a column and fills defaults', () => {
		const m = autoMap(['Name', 'Notes A', 'Path'], fields);
		m.columns['Notes A'] = { field: 'body' };
		m.columns['Name'] = { field: 'name' };
		m.columns['Path'] = { field: null, split: { separator: '/', fields: ['parentDirectory', 'childDirectory'] } };
		m.defaults.visibility = 'Players';
		m.defaults.body = 'unused';
		const byKey = new Map(fields.map((f) => [f.key, f]));
		expect(mapRow(['Name', 'Notes A', 'Path'], ['X', 'Hello', 'World/Locations/Cities'], m, byKey)).toEqual({
			name: 'X',
			body: 'Hello',
			parentDirectory: 'World',
			childDirectory: 'Locations/Cities',
			visibility: 'Players'
		});
	});

	it('reuses a saved mapping on a file with the same columns, compared loosely', () => {
		const m = autoMap(['Title', 'Keywords'], fields);
		expect(presetFit(m, ['title', 'KEYWORDS', 'extra'])).toBe(1);
		const again = adaptMapping(readMapping(JSON.parse(JSON.stringify(m)))!, ['title', 'KEYWORDS'], fields);
		expect(again.columns.title.field).toBe('name');
		expect(again.columns.KEYWORDS.field).toBe('tags');
	});
});

describe('checks', () => {
	const check = (values: Record<string, string>[], over: Partial<ImportContext> = {}, opts = defaultOptions()) => {
		const c = new Checker(ctx(over), dest, opts);
		const recs = draftRecords(values);
		c.setRecords(recs);
		return { c, recs };
	};

	it('classifies records as error, warning, duplicate and valid', () => {
		const { c, recs } = check([{ name: '' }, { name: 'Primm', visibility: 'Players', image: 'missing.png' }, { name: 'new vegas' }, { name: 'Primm Station' }]);
		const st = recs.map((r) => statusOf(r, c.issues(r), c.duplicates(r), undefined));
		expect(st).toEqual(['error', 'warning', 'duplicate', 'valid']);
		expect(c.issues(recs[0])[0]).toMatchObject({ field: 'name', level: 'error', code: 'required' });
		expect(c.duplicates(recs[2])!.existing[0]).toMatchObject({ reason: 'normalized', record: { id: 'e1' } });
	});

	it('finds duplicates by ID, source ID, similar names and within the file; skips them by default', () => {
		const { c, recs } = check([{ name: 'X', id: 'e2' }, { name: 'Y', externalId: 'NV-1' }, { name: 'Goodspring' }, { name: 'Twin' }, { name: 'twin' }]);
		expect(c.duplicates(recs[0])!.existing[0].reason).toBe('id');
		expect(c.duplicates(recs[1])!.existing[0].reason).toBe('source');
		expect(c.duplicates(recs[2])!.existing[0]).toMatchObject({ reason: 'similar', record: { id: 'e2' } });
		expect(c.duplicates(recs[3])).toBeNull();
		expect(c.duplicates(recs[4])!.inFile).toBe(recs[3].rid);
		const st = statusOf(recs[2], c.issues(recs[2]), c.duplicates(recs[2]), undefined);
		expect(plannedAction(st, c.duplicates(recs[2]), undefined)).toBe('skip');
		expect(plannedAction('duplicate', c.duplicates(recs[2]), { action: 'update' })).toBe('skip'); // no target: never overwrite
	});

	it('resolves directories, plans new ones within the Directory Manager limits, and refuses archived ones', () => {
		const { c, recs } = check([
			{ name: 'A', directory: 'World / Locations / Cities' },
			{ name: 'B', parentDirectory: 'World', childDirectory: 'Locations' },
			{ name: 'C', directory: 'Locations / Towns' },
			{ name: 'D', directory: 'Old' }
		]);
		expect(c.directoryOf(recs[0])).toMatchObject({ status: 'existing', id: 'd-city' });
		expect(c.directoryOf(recs[1])).toMatchObject({ status: 'existing', id: 'd-loc' });
		expect(c.directoryOf(recs[2])).toMatchObject({ status: 'create', parentId: 'd-loc', missing: ['Towns'] });
		expect(c.directoryOf(recs[3]).status).toBe('archived');
		expect(c.issues(recs[3]).some((i) => i.code === 'directory.archived')).toBe(true);
		// a seventh directory at one level is refused
		const many = check(Array.from({ length: 6 }, (_, i) => ({ name: `R${i}`, directory: `Region ${i}` })));
		const blocked = many.recs.filter((r) => many.c.directoryOf(r).status === 'blocked');
		expect(blocked.length).toBe(1); // Locations already uses one of the six slots (archived Old does not count)
	});

	it('blocks new directories when creating them is off', () => {
		const opts = { ...defaultOptions(), createDirectories: false };
		const { c, recs } = check([{ name: 'A', directory: 'Places' }], {}, opts);
		expect(c.issues(recs[0]).find((i) => i.code === 'directory.unresolved')?.level).toBe('error');
		const noRight = check([{ name: 'A', directory: 'Places' }], { canCreateDirectories: false });
		expect(noRight.c.issues(noRight.recs[0]).some((i) => i.message.includes("can't create"))).toBe(true);
	});

	it('resolves references to existing records, to records in the file (temporary ids), and reports broken ones', () => {
		const { c, recs } = check([
			{ name: 'Strip', externalId: 'tmp-1' },
			{ name: 'Casino', parent: 'tmp-1', affiliation: 'Brotherhood of Steel', related: 'Member of: Brotherhood of Steel; Nowhere' }
		]);
		expect(c.resolveRef('tmp-1', [], recs[1])).toEqual({ status: 'import', rid: recs[0].rid, name: 'Strip' });
		expect(c.resolveRef('Brotherhood of Steel', ['faction'])).toMatchObject({ status: 'existing', id: 'f1' });
		const issues = c.issues(recs[1]);
		expect(issues.filter((i) => i.code === 'reference.missing').map((i) => i.field)).toEqual(['related']);
		const fin = finalize(c, recs[1], undefined) as Exclude<ReturnType<typeof finalize>, { action: 'skip' | 'excluded' | 'error' }>;
		expect(fin.relations.map((r) => [r.label, r.typeId, r.ref.status])).toEqual([
			['Member of', 'rt', 'existing'],
			['related to', null, 'missing']
		]);
	});

	it('offers deterministic fixes', () => {
		const { c, recs } = check([{ name: 'A', visibility: 'sometimes', tags: 'x, X, y' }]);
		const fixes = c.issues(recs[0]).filter((i) => i.fix);
		expect(fixes.map((i) => [i.field, i.fix!.value])).toEqual([
			['tags', 'x, y'],
			['visibility', 'GM']
		]);
	});

	it('finalizes records with the most restrictive visibility by default', () => {
		const { c, recs } = check([{ name: ' A ', body: '<p>Hi <script>x</script></p>' }]);
		const fin = finalize(c, recs[0], undefined) as { visibility: string; name: string; body: string };
		expect(fin.visibility).toBe('gm');
		expect(fin.name).toBe('A');
		expect(fin.body).toBe('Hi');
	});
});

describe('cleanup tools', () => {
	const recs = () =>
		draftRecords([
			{ name: '  the  old mill ', body: 'a\r\n\r\n\r\nb', tags: 'x, X' },
			{ name: 'NEW TOWN', body: '<b>bold</b>', tags: '' }
		]);
	it('previews how many records change before applying, and never touches other fields', () => {
		const r = recs();
		const op = CLEANUP_OPS.find((o) => o.id === 'trim')!;
		const p = cleanupPreview(r, op, { fields: ['name'], rids: null, emptyOnly: false }, {});
		expect(p.changes.length).toBe(1);
		expect(p.changes[0]).toMatchObject({ field: 'name', before: '  the  old mill ', after: 'the  old mill' });
		const applied = applyCleanup(r, p.changes);
		expect(applied[0].values.name).toBe('the  old mill');
		expect(applied[0].values.body).toBe('a\r\n\r\n\r\nb');
	});
	it('title-cases, normalizes line endings, removes empty lines and converts HTML', () => {
		const r = recs();
		const run = (id: string, fieldsList: string[], args = {}) => applyCleanup(r, cleanupPreview(r, CLEANUP_OPS.find((o) => o.id === id)!, { fields: fieldsList, rids: null, emptyOnly: false }, args).changes);
		expect(run('title-case', ['name'])[1].values.name).toBe('New Town');
		expect(run('line-endings', ['body'])[0].values.body).toBe('a\n\n\nb');
		expect(run('empty-lines', ['body'])[0].values.body).toBe('a\r\nb');
		expect(run('html-to-markdown', ['body'])[1].values.body).toBe('**bold**');
		expect(run('dedupe-tags', ['tags'])[0].values.tags).toBe('x');
		expect(run('replace', ['name'], { find: 'old', replace: 'Old', regex: false, matchCase: true })[0].values.name).toBe('  the  Old mill ');
	});
	it('can target empty fields only, for defaults', () => {
		const r = recs();
		const p = cleanupPreview(r, CLEANUP_OPS.find((o) => o.id === 'fill-empty')!, { fields: ['tags'], rids: null, emptyOnly: true }, { value: 'Imported' });
		expect(p.changes.map((c) => c.rid)).toEqual([r[1].rid]);
	});
});

describe('templates', () => {
	it('builds blank, example and directory templates from the destination fields', () => {
		const blank = templateFor(dest, ctx(), { format: 'csv', variant: 'blank' });
		expect(blank.text.split('\r\n')[0]).toBe('﻿Name,Summary,Description,Directory,Parent Directory,Child Directory,Tags,Visibility,Image,Parent Page,Related,Source ID,Campaign Ledger ID,Affiliation,Role');
		const ex = templateFor(dest, ctx(), { format: 'csv', variant: 'example' });
		expect(ex.text.split('\r\n').length).toBeGreaterThan(2);
		const dir = templateFor(dest, ctx(), { format: 'json', variant: 'directory', directoryPath: 'Locations / Cities' });
		const parsed = JSON.parse(dir.text);
		expect(parsed[0].Directory).toBe('World / Locations / Cities');
		expect(dir.fileName).toMatch(/\.json$/);
	});
});
