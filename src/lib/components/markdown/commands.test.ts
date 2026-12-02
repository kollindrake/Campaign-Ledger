import { describe, expect, it } from 'vitest';
import * as md from './commands';

const apply = (text: string, start: number, end: number, cmd: (s: md.Sel) => md.Edit | null) => {
	const e = cmd({ text, start, end });
	if (!e) return null;
	const out = text.slice(0, e.from) + e.insert + text.slice(e.to);
	return { out, sel: out.slice(e.selStart, e.selEnd), caret: e.selStart };
};

describe('Markdown editor commands', () => {
	it('wraps and unwraps a selection', () => {
		expect(apply('a word here', 2, 6, (s) => md.wrap(s, '**', '**', 'x'))).toMatchObject({ out: 'a **word** here', sel: 'word' });
		expect(apply('a **word** here', 4, 8, (s) => md.wrap(s, '**', '**', 'x'))).toMatchObject({ out: 'a word here', sel: 'word' });
		expect(apply('ab', 1, 1, (s) => md.wrap(s, '*', '*', 'italic'))).toMatchObject({ out: 'a*italic*b', sel: 'italic' });
		expect(apply('a word  b', 1, 8, (s) => md.wrap(s, '==', '==', 'x'))!.out).toBe('a ==word==  b');
	});
	it('makes and unmakes lists', () => {
		expect(apply('one\ntwo', 0, 7, (s) => md.prefixLines(s, '1. '))!.out).toBe('1. one\n2. two');
		expect(apply('- one\n- two', 0, 11, (s) => md.prefixLines(s, '- '))!.out).toBe('one\ntwo');
		expect(apply('- one', 0, 0, (s) => md.prefixLines(s, '- [ ] '))!.out).toBe('- [ ] one');
	});
	it('continues and ends lists on Enter', () => {
		expect(apply('- one', 5, 5, md.continueList)).toMatchObject({ out: '- one\n- ' });
		expect(apply('9. one', 6, 6, md.continueList)!.out).toBe('9. one\n10. ');
		expect(apply('- [x] done', 10, 10, md.continueList)!.out).toBe('- [x] done\n- [ ] ');
		expect(apply('- one\n- ', 8, 8, md.continueList)!.out).toBe('- one\n\n');
		expect(apply('- one\n  - ', 10, 10, md.continueList)!.out).toBe('- one\n- ');
		expect(apply('plain', 5, 5, md.continueList)).toBeNull();
	});
	it('sets headings and alignment', () => {
		expect(apply('Title', 2, 2, (s) => md.heading(s, 2))!.out).toBe('## Title');
		expect(apply('## Title', 2, 2, (s) => md.heading(s, 2))!.out).toBe('Title');
		expect(apply('## Title', 2, 2, (s) => md.heading(s, 3))!.out).toBe('### Title');
		expect(apply('## Title', 0, 0, (s) => md.align(s, 'center'))!.out).toBe('## {center} Title');
		expect(apply('{center} Para', 0, 0, (s) => md.align(s, null))!.out).toBe('Para');
	});
	it('wraps lines in containers with blank lines around', () => {
		expect(apply('Intro\nSecret bit\nOutro', 7, 9, (s) => md.container(s, 'secret', '', 'x'))!.out).toBe('Intro\n\n:::secret\nSecret bit\n:::\n\nOutro');
		expect(apply('', 0, 0, (s) => md.container(s, 'callout', 'lore Lore', 'Text'))).toMatchObject({ out: ':::callout lore Lore\nText\n:::\n', sel: 'Text' });
	});
	it('adds links and footnotes', () => {
		expect(apply('see here', 4, 8, md.link)).toMatchObject({ out: 'see [here](https://)', sel: 'https://' });
		const f = apply('One. Two.', 4, 4, md.footnote)!;
		expect(f.out).toBe('One.[^1] Two.\n\n[^1]: Footnote text');
		expect(f.sel).toBe('Footnote text');
		expect(apply(f.out, 13, 13, md.footnote)!.out).toBe('One.[^1] Two.[^2]\n\n[^1]: Footnote text\n[^2]: Footnote text');
	});
	it('indents list lines', () => {
		expect(apply('- a\n- b', 6, 6, (s) => md.indentLines(s, 1))!.out).toBe('- a\n  - b');
		expect(apply('- a\n  - b', 8, 8, (s) => md.indentLines(s, -1))!.out).toBe('- a\n- b');
	});
});
