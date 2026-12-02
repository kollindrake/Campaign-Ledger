import { describe, expect, it } from 'vitest';
import { doc, docFromMarkdown, normalizeDoc, plainText, refIds, toMarkdown } from './richtext';
import { createSeed } from './server/seed';
import type { DocNode } from './types';

const rt = (md: string) => {
	const d = doc(md);
	const back = toMarkdown(d);
	expect(doc(back), `re-parsing:\n${back}`).toEqual(d);
	return d;
};

describe('Ledger Markdown', () => {
	it('parses inline marks, nested and combined', () => {
		const d = rt('**bold _it_** and *em* ++u++ ~~s~~ ==hi== x^2^ H~2~O `a*b` ***both***');
		const p = d.content[0];
		expect(p.type).toBe('paragraph');
		const nodes = p.type === 'paragraph' ? p.content : [];
		const marks = (t: string) => nodes.find((n) => n.type === 'text' && n.text === t);
		expect(marks('it')).toEqual({ type: 'text', text: 'it', marks: [{ type: 'bold' }, { type: 'italic' }] });
		expect(marks('em')).toMatchObject({ marks: [{ type: 'italic' }] });
		expect(marks('hi')).toMatchObject({ marks: [{ type: 'highlight' }] });
		expect(marks('2')).toBeTruthy();
		expect(marks('a*b')).toMatchObject({ marks: [{ type: 'code' }] });
		expect(marks('both')).toMatchObject({ marks: [{ type: 'bold' }, { type: 'italic' }] });
	});

	it('leaves stray symbols and snake_case alone', () => {
		const d = rt('2 * 3 * 4, snake_case_name, a ~ b, 5^ and [not a link]');
		expect(plainText(d)).toBe('2 * 3 * 4, snake_case_name, a ~ b, 5^ and [not a link]');
	});

	it('keeps only safe links', () => {
		const d = rt('[site](https://example.com) [bad](javascript:alert(1)) [in app](/c/x/e/y) [**bold link**](https://a.b/c)');
		const p = d.content[0];
		const links = p.type === 'paragraph' ? p.content.filter((n) => n.type === 'text' && n.marks?.some((m) => m.type === 'link')) : [];
		expect(links.map((n) => n.type === 'text' && n.text)).toEqual(['site', 'in app', 'bold link']);
		expect(plainText(d)).toContain('[bad](javascript:alert(1))');
	});

	it('nests lists, tasks and keeps numbering', () => {
		const d = rt('- one\n  - one a\n  - one b\n- two\n\n3. third\n4. fourth\n\n- [ ] open\n- [x] done');
		expect(d.content.map((b) => b.type)).toEqual(['bulletList', 'orderedList', 'taskList']);
		const ul = d.content[0];
		expect(ul.type === 'bulletList' && ul.content[0].content.map((b) => b.type)).toEqual(['paragraph', 'bulletList']);
		const ol = d.content[1];
		expect(ol.type === 'orderedList' && ol.attrs?.start).toBe(3);
		const tl = d.content[2];
		expect(tl.type === 'taskList' && tl.content.map((t) => t.attrs.checked)).toEqual([false, true]);
	});

	it('keeps several paragraphs in one list item', () => {
		const d = rt('1. First line\n\n   Second paragraph\n2. Next');
		const ol = d.content[0];
		expect(d.content).toHaveLength(1);
		expect(ol.type === 'orderedList' && ol.content[0].content.map((b) => b.type)).toEqual(['paragraph', 'paragraph']);
	});

	it('parses footnotes, wherever the definition sits', () => {
		const d = rt('[^n]: The *old* name.\n\nThe Shoals[^n] are cold.[^missing]');
		const p = d.content[0];
		expect(p.type === 'paragraph' && p.content.map((n) => n.type)).toEqual(['text', 'footnote', 'text']);
		expect(toMarkdown(d)).toBe('The Shoals[^1] are cold.\\[\\^missing]\n\n[^1]: The *old* name.');
	});

	it('handles code blocks, hard breaks and headings', () => {
		const d = rt('# Title\n\n```js\nconst a = **1**;\n\n```\n\nLine one\\\nLine two  \nLine three\n\n#### {center} Small');
		expect(d.content.map((b) => b.type)).toEqual(['heading', 'codeBlock', 'paragraph', 'heading']);
		const p = d.content[2];
		expect(p.type === 'paragraph' && p.content.filter((n) => n.type === 'hardBreak')).toHaveLength(2);
		expect(d.content[3]).toMatchObject({ attrs: { level: 4, textAlign: 'center' } });
	});

	it('round-trips every container, table and image', () => {
		rt(
			[
				'{center} Centred',
				':::callout warning Mind the gap',
				'Text with [[e-1|Name]].',
				':::',
				':::aside lore',
				'aside text',
				':::',
				':::spoiler Who did it',
				'The butler.',
				':::',
				':::details More {open}',
				'- a',
				':::',
				':::secret',
				'Only the GM.',
				':::',
				':::columns',
				'Left',
				'+++',
				'Right',
				':::',
				'| A | B \\| C |',
				'| --- | --- |',
				'| `x|y` | **z** |',
				'',
				'![Map](0123456789abcdef.png "The coast"){wide}',
				'',
				'> Quoted',
				'> — Someone'
			].join('\n')
		);
	});

	it('escapes text that looks like syntax', () => {
		const d: DocNode = {
			type: 'doc',
			content: [
				{ type: 'paragraph', content: [{ type: 'text', text: '# not a heading *really* [x](y) - 1. ==no== a_b _c_ \\ | ~5~' }] },
				{ type: 'paragraph', content: [{ type: 'text', text: '1. not a list' }] },
				{ type: 'paragraph', content: [{ type: 'text', text: ':::callout' }] },
				{ type: 'paragraph', content: [{ type: 'text', text: '---' }] },
				{ type: 'paragraph', content: [{ type: 'text', text: '- dash' }] }
			]
		};
		expect(doc(toMarkdown(d))).toEqual(d);
	});

	it('round-trips every seeded entry body', () => {
		const data = createSeed();
		const bodies = data.entries.map((e) => e.body);
		expect(bodies.length).toBeGreaterThan(20);
		for (const b of bodies) {
			const d = normalizeDoc(b);
			expect(doc(toMarkdown(d)), toMarkdown(d)).toEqual(d);
		}
	});

	it('reaches a fixed point on awkward input', () => {
		const samples = [
			'**unclosed *mixed** text*',
			'*a **b** c*',
			'**a*b***c',
			'~~a~~~b~ ~c~~~d~~',
			'- item\ncontinued\n- next',
			'> a\n>\n> b',
			'| a |\n| b |',
			'1) one\n2) two',
			'text [^1]\n\n[^1]: note with [^1] inside',
			'`` code with ` tick ``',
			'::: not a container',
			'***',
			'- \n- [ ]',
			'[[bad id]] [[ok-id]]'
		];
		for (const s of samples) {
			const a = doc(s);
			const b = doc(toMarkdown(a));
			expect(b, `${s}\n→\n${toMarkdown(a)}`).toEqual(a);
		}
	});

	it('keeps secrets out of plain text and references', () => {
		const d = doc('Open [[e-1|One]].\n\n:::secret\nHidden [[e-2|Two]].\n:::');
		expect(plainText(d)).not.toContain('Hidden');
		expect(refIds(d)).toEqual(['e-1']);
		expect(refIds(d, true)).toEqual(['e-1', 'e-2']);
	});

	it('drops references the author may not use, including in footnotes', () => {
		const d = docFromMarkdown('See [[e-1|One]][^a].\n\n[^a]: and [[e-2|Two]]', (id) => id === 'e-1');
		expect(refIds(d)).toEqual(['e-1']);
		expect(plainText(d)).toBe('See One.');
	});

	it('normalizes hostile JSON', () => {
		const d = normalizeDoc({
			type: 'doc',
			content: [
				{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'evil' }] }] },
				{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: 'yes' }, content: [] }] },
				{ type: 'codeBlock', attrs: { language: '"><script>' }, content: [{ type: 'text', text: 'a' }] }
			]
		});
		expect(d.content[0]).toEqual({ type: 'paragraph', content: [{ type: 'text', text: 'x' }] });
		expect(d.content[1]).toEqual({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [] }] });
		expect(d.content[2]).toEqual({ type: 'codeBlock', content: [{ type: 'text', text: 'a' }] });
	});
});

describe('Ledger Markdown details', () => {
	it('keeps entry links with labels inside table cells', () => {
		const d = rt('| Ship | Captain |\n| --- | --- |\n| Lantern | [[nt-mags|Mags]] |');
		const t = d.content[0];
		expect(t.type === 'table' && t.content[1].content).toHaveLength(2);
		expect(refIds(d)).toEqual(['nt-mags']);
	});
	it('accepts alignment at the end of a line too', () => {
		expect(rt('## Title {center}').content[0]).toMatchObject({ attrs: { level: 2, textAlign: 'center' } });
		expect(rt('Para {right}').content[0]).toMatchObject({ attrs: { textAlign: 'right' } });
		const literal = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ends with {center}' }] }] } as DocNode;
		expect(doc(toMarkdown(literal))).toEqual(literal);
	});
});
