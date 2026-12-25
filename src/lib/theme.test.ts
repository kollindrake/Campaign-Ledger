import { describe, expect, it } from 'vitest';
import { scopeCustomCss } from './theme-css';
import { contrastChecks, defaultTheme, normalizeTheme, resolvePalette, themeVars } from './theme';

describe('custom CSS scoping', () => {
	const S = '[data-ledger-theme="c-a"]';
	it('prefixes every selector and maps :root/body to the scope', () => {
		const out = scopeCustomCss(
			':root { --x: 1 }\nbody .ledger-card, .ledger-banner-title { color: red }\n@media (max-width: 600px) { .ledger-banner { height: 10px } }',
			'c-a'
		);
		expect(out.problems).toEqual([]);
		expect(out.css).toContain(`${S} {`);
		expect(out.css).toContain(`${S} .ledger-card,`);
		expect(out.css).toContain(`${S} .ledger-banner-title`);
		expect(out.css).toMatch(/@media \(max-width: 600px\) \{\s*\[data-ledger-theme="c-a"\] \.ledger-banner/);
	});
	it('drops unsafe rules with line numbers and keeps the rest', () => {
		const out = scopeCustomCss(
			'@import "x.css";\n.a { background: url(https://evil/x) ; color: red }\n.b { position: fixed; z-index: 999 }\n@font-face { font-family: x }',
			'c-a'
		);
		expect(out.problems.map((p) => p.line)).toEqual([1, 2, 3, 3, 4]);
		expect(out.css).not.toMatch(/url|import|fixed|999|font-face/);
		expect(out.css).toContain('color: red');
	});
	it('refuses anything that could close the style element', () => {
		const out = scopeCustomCss('.a { content: "</style><script>" }', 'c-a');
		expect(out.failed).toBe(true);
		expect(out.css).toBe('');
	});
	it('reports parse errors', () => {
		const out = scopeCustomCss('.a { color: red', 'c-a');
		expect(out.failed).toBe(true);
		expect(out.problems[0].line).toBe(1);
	});
});

describe('theme values', () => {
	it('keeps the default dashboard unchanged: no colours are set', () => {
		const vars = themeVars(defaultTheme());
		expect(vars).not.toMatch(/--paper|--ink:|--accent-l/);
	});
	it('rejects junk input', () => {
		const t = normalizeTheme({
			colors: { background: 'red;}body{x' },
			type: { headingFont: 'Comic' },
			banner: { source: 'upload', image: '../../etc/passwd' }
		});
		expect(t.colors.background).toBeNull();
		expect(t.type.headingFont).toBe('chakra-petch');
		expect(t.banner.source).toBe('none');
	});
	it('fills a partial palette from matching defaults', () => {
		const p = resolvePalette({ ...defaultTheme().colors, background: '#101820' });
		expect(p.dark).toBe(true);
		expect(p.colors.text).toBe('#f7eae8');
	});
	it('flags unreadable colours', () => {
		const t = defaultTheme();
		t.colors.background = '#ffffff';
		t.colors.text = '#eeeeee';
		expect(contrastChecks(t, '#1f6a85').find((c) => c.label === 'Body text on page')!.ok).toBe(false);
	});
});
