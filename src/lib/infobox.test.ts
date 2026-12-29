import { describe, expect, it } from 'vitest';
import { findInfoboxes, infoboxToMarkdown, parseInfobox } from './infobox';
import { renderRich } from './render-doc';
import { doc, normalizeDoc, plainText, refIds, toMarkdown } from './richtext';
import { resolveTitleLinks, toNameLinks } from './wikilinks';

const DOG = [
	':::infobox Norwegian Lundehund',
	'![A dog](0123456789abcdef.png "A Norwegian Lundehund")',
	'',
	'| Other names | Norsk Lundehund<br>Norwegian Puffin Dog |',
	'| Origin | [[w-norway|Norway]] |',
	'',
	':::details Traits {open}',
	'',
	'| Weight | 6–7 kg |',
	'',
	':::',
	'',
	'## Standards',
	'',
	'| FCI | Group 5 | [standard](https://example.com) |',
	'',
	'[[w-dog|Dog]]',
	'',
	'#### **Dog** (*Canis*)',
	':::'
].join('\n');

const strict = (s: string) => s.replace(/\n{2,}/g, '\n');

describe('infobox text', () => {
	it('parses, writes back the same, and survives validation', () => {
		const d = doc(`${DOG}\n\nAfter`);
		expect(d.content.map((b) => b.type)).toEqual(['infobox', 'paragraph']);
		const box = d.content[0];
		expect(box.type === 'infobox' && box.content.map((b) => b.type)).toEqual(['image', 'table', 'details', 'heading', 'table', 'paragraph', 'heading']);
		expect(doc(toMarkdown(d))).toEqual(d);
		expect(normalizeDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
		expect(refIds(d)).toEqual(['w-norway', 'w-dog']);
		expect(plainText(d)).toContain('Norwegian Puffin Dog');
	});

	it('reads the options after the title', () => {
		const attrs = (l: string) => (doc(`${l}\nx\n:::`).content[0] as { attrs: unknown }).attrs;
		expect(attrs(':::infobox Ports {left} {folded}')).toEqual({ title: 'Ports', side: 'left', fold: 'closed' });
		expect(attrs(':::infobox {full} {foldable}')).toEqual({ title: '', side: 'full', fold: 'open' });
		expect(attrs(':::infobox Ports {right}')).toEqual({ title: 'Ports' });
	});

	it('breaks lines with <br> in table cells only, and keeps a literal one', () => {
		const d = doc('| a<br>b | \\<br> |\n\nsay <br> here');
		const t = d.content[0];
		expect(t.type === 'table' && t.content[0].content.map((c) => c.content[0].content.map((n) => n.type))).toEqual([['text', 'hardBreak', 'text'], ['text']]);
		expect(plainText(d)).toContain('say <br> here');
		expect(doc(toMarkdown(d))).toEqual(d);
	});

	it('gives readers sections and rows, without GM secrets or headings in the contents list', () => {
		const d = doc('[TOC]\n\n## Real\n\n:::infobox X\n## Section\n:::secret\n| True name | Vex |\n:::\n:::');
		const opt = { resolve: () => null, asset: (f: string) => f };
		const player = renderRich(d, { ...opt, gm: false });
		expect(JSON.stringify(player)).not.toContain('Vex');
		expect(player[0]).toMatchObject({ t: 'toc', items: [{ text: 'Real' }] });
		expect(player[2]).toMatchObject({ t: 'infobox', side: 'right', fold: 'none' });
		expect(JSON.stringify(renderRich(d, { ...opt, gm: true }))).toContain('Vex');
	});

	it('keeps a link with other words in one cell, whether or not it matches an entry', () => {
		const targets = [{ id: 'w-1a2b3c4d', name: 'Norway' }];
		for (const link of ['((Norway|the north))', '((Nowhere|the north))']) {
			const t = doc(resolveTitleLinks(`| From | ${link} |`, targets).text).content[0];
			expect(t.type === 'table' && t.content[0].content).toHaveLength(2);
		}
	});
});

describe('infobox form', () => {
	it('reads every part and writes the same document', () => {
		const box = parseInfobox(DOG);
		expect(box.title).toBe('Norwegian Lundehund');
		expect(box.items.map((i) => i.type)).toEqual(['image', 'row', 'row', 'section', 'row', 'section', 'row', 'line', 'band']);
		expect(box.items[1]).toEqual({ type: 'row', cells: ['Other names', 'Norsk Lundehund\nNorwegian Puffin Dog'] });
		expect(box.items[3]).toEqual({ type: 'section', title: 'Traits', fold: 'open' });
		expect(doc(infoboxToMarkdown(box))).toEqual(doc(DOG));
	});

	it('opens saved text the way the editor shows it', () => {
		const shown = toNameLinks(toMarkdown(doc(DOG)), (id) => ({ name: id === 'w-dog' ? 'Dog' : 'Norway', slug: 'x', ambiguous: true }));
		const box = parseInfobox(shown);
		expect(box.items[2]).toEqual({ type: 'row', cells: ['Origin', '((x|Norway))'] });
		expect(strict(infoboxToMarkdown(box))).toBe(strict(shown));
	});

	it('keeps what it has no field for', () => {
		const src = ':::infobox X\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n- one\n- two\n\n:::secret\n| True name | Vex |\n:::\n\n:::details More\na\n:::\n\nafter\n:::';
		const box = parseInfobox(src);
		expect(box.items.filter((i) => i.type === 'raw')).toHaveLength(3);
		expect(doc(infoboxToMarkdown(box))).toEqual(doc(src));
	});

	it('writes awkward values so they stay in their field, and drops empty parts', () => {
		const cells = ['A|B', 'x | y\nsecond ((Place|the | bar))'];
		const box = { title: ' T ', items: [{ type: 'row' as const, cells }, { type: 'row' as const, cells: ['', ''] }, { type: 'line' as const, text: ':::' }, { type: 'line' as const, text: '  ' }] };
		const md = infoboxToMarkdown(box);
		expect(findInfoboxes(md)).toEqual([{ from: 0, to: md.length }]);
		const again = parseInfobox(md);
		expect(again.items).toHaveLength(2);
		expect(again.items[0]).toEqual({ type: 'row', cells });
		expect(infoboxToMarkdown({ title: '', items: [] })).toBe(':::infobox\n:::');
	});

	it('finds infoboxes, past nested blocks and outside code', () => {
		const text = `Intro\n\n\`\`\`\n:::infobox no\n:::\n\`\`\`\n\n${DOG}\n\nMid\n\n:::infobox Two\nx\n:::`;
		expect(findInfoboxes(text).map((r) => text.slice(r.from, r.to))).toEqual([DOG, ':::infobox Two\nx\n:::']);
	});
});
