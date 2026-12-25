import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { accentVars, contrast } from './color';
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
		expect(p.colors.text).toBe('#dbebd3');
	});
	it('flags unreadable colours', () => {
		const t = defaultTheme();
		t.colors.background = '#ffffff';
		t.colors.text = '#eeeeee';
		expect(contrastChecks(t, '#1f6a85').find((c) => c.label === 'Body text on page')!.ok).toBe(false);
	});
});

const css = readFileSync('src/app.css', 'utf8');

describe('Digital Rust, the default', () => {
	const token = (name: string) => css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))![1];
	const surfaces = ['paper', 'surface', 'surface-2', 'surface-3'].map(token);
	it('reads on every surface', () => {
		for (const text of ['ink', 'ink-2', 'ink-3', 'accent-d', 'accent-hover', 'focus', 'hidden', 'warn', 'info', 'tone-ally', 'tone-neutral', 'tone-rival']) {
			for (const s of surfaces) expect(contrast(token(text), s), `--${text} on ${s}`).toBeGreaterThanOrEqual(4.5);
		}
		// walls of buttons and fields
		for (const s of surfaces) expect(contrast(token('rule-strong'), s)).toBeGreaterThanOrEqual(3);
		for (const fill of ['accent-fill', 'accent-hover']) expect(contrast(token('on-accent'), token(fill))).toBeGreaterThanOrEqual(4.5);
	});
	it('is what the default accent and an unfinished dark palette use', () => {
		expect(accentVars('#65be47')).toContain(`--accent-d:${token('accent-d')};--accent-fill:${token('accent-fill')};--accent-hover:${token('accent-hover')};--on-accent:${token('on-accent')};`);
		const p = resolvePalette({ ...defaultTheme().colors, background: '#101820' }).colors;
		expect([p.panel, p.text, p.muted, p.border, p.focus]).toEqual(['surface', 'ink', 'ink-3', 'rule', 'focus'].map(token));
	});
	it('keeps a chosen accent exactly as the fill, with text that reads on it', () => {
		const v = accentVars('#7a2f8c');
		expect(v).toContain('--accent-fill:#7a2f8c;');
		expect(v).toContain('--on-accent:#ffffff;');
		expect(v).not.toContain('#92d879');
	});
	it('lightens a dark text colour chosen without a palette, and leaves a full palette alone', () => {
		const t = defaultTheme();
		t.colors.link = '#3d2a17';
		t.colors.heading = '#ffe0a0';
		const link = themeVars(t).match(/--link:(#[0-9a-f]{6})/)![1];
		expect(contrast(link, token('surface'))).toBeGreaterThanOrEqual(4.5);
		expect(themeVars(t)).toContain('--heading:#ffe0a0');
		t.colors.background = '#ffffff';
		expect(themeVars(t)).toContain('--link:#3d2a17');
	});
	it('gives a light palette dark status colours and no glow', () => {
		const t = defaultTheme();
		t.colors.background = '#ffffff';
		const vars = themeVars(t);
		expect(vars).toMatch(/--glow:0%/);
		for (const k of ['hidden', 'warn', 'info', 'tone-ally', 'tone-neutral', 'tone-rival']) expect(contrast(vars.match(new RegExp(`--${k}:(#[0-9a-f]{6})`))![1], '#dfecd8'), k).toBeGreaterThanOrEqual(4.5);
	});
});
