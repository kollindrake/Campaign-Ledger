import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { scopeViewerCss } from './viewer-css';

describe('the PDF viewer stylesheet', () => {
	it('is scoped to the reader, nested rules and variables included', () => {
		const out = scopeViewerCss(':root { color-scheme: light dark; --page-margin: 1px; }\n.sidebar, .dialog { width: 9px; .in { top: 0; } }\n@media print { .sidebar { left: 0; } }\n@keyframes k { from { top: 0; } }');
		expect(out).toBe(':root { --page-margin: 1px; }\n:where(.pdf-container) .sidebar, :where(.pdf-container) .dialog { width: 9px; .in { top: 0; } }\n@media print { :where(.pdf-container) .sidebar { left: 0; } }\n@keyframes k { from { top: 0; } }');
	});
	it('leaves nothing in the installed version that reaches the rest of the app', () => {
		const root = postcss.parse(scopeViewerCss(readFileSync('node_modules/pdfjs-dist/web/pdf_viewer.css', 'utf8')));
		const loose: string[] = [];
		root.walkRules((rule) => {
			for (let p = rule.parent; p && p.type !== 'root'; p = p.parent) if (p.type === 'rule' || /keyframes$/.test((p as postcss.AtRule).name)) return;
			for (const s of rule.selectors) if (!s.startsWith(':where(.pdf-container) ') && !(s.startsWith(':root') && rule.nodes.every((d) => d.type !== 'decl' || d.prop.startsWith('--')))) loose.push(s);
		});
		expect(loose).toEqual([]);
	});
});
