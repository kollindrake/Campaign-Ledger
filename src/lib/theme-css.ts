import postcss, { type AtRule, type ChildNode, type Declaration, type Rule } from 'postcss';
import { CUSTOM_CSS_MAX, scopeSelector } from './theme';

// Parses a GM's custom CSS and rewrites it so it can only style the campaign
// dashboard. Used by the server when publishing (the authoritative copy) and
// by the Appearance editor for live preview.
//
// Rules:
//   - Every selector is prefixed with the campaign scope. `:root`, `html`,
//     `body` and `:scope` mean the scope itself.
//   - Allowed at-rules: @media, @supports, @container. Everything else
//     (@import, @font-face, @keyframes, @layer, @page, @namespace...) is refused.
//   - No url(), image-set(), expression(), behavior or -moz-binding: custom CSS
//     cannot load anything or leak what is on the page.
//   - No position: fixed and no z-index above 40, so nothing can be drawn over
//     the account controls, dialogs or the sidebar menu.
//   - No "<" anywhere, so the output can never close its <style> element.
// Problems are reported with line numbers; the offending rule or declaration
// is dropped and the rest is kept.

export interface CssProblem {
	line: number | null;
	message: string;
}

export interface ScopedCss {
	css: string;
	problems: CssProblem[];
	/** true when the input could not be parsed at all */
	failed: boolean;
}

const ALLOWED_AT = new Set(['media', 'supports', 'container']);
const BANNED_VALUE = /url\s*\(|image-set\s*\(|image\s*\(|expression\s*\(|javascript:|@import|\\/i;
const BANNED_PROP = /^(behavior|-moz-binding|-ms-behavior)$/i;
const ROOTISH = /^(:root|html|body|:scope)(?![\w-])/i;

function lineOf(node: ChildNode): number | null {
	return node.source?.start?.line ?? null;
}

function scopeOne(sel: string, scope: string): string {
	const s = sel.trim();
	if (!s) return s;
	if (ROOTISH.test(s)) {
		// `body .x` -> `[scope] .x`; `html body` -> `[scope]`
		let rest = s;
		while (ROOTISH.test(rest)) rest = rest.replace(ROOTISH, '').trimStart();
		return rest ? `${scope} ${rest}` : scope;
	}
	if (s.startsWith('&')) return s; // nesting selector inside a scoped parent
	return `${scope} ${s}`;
}

export function scopeCustomCss(input: string, campaignId: string): ScopedCss {
	const problems: CssProblem[] = [];
	const text = input ?? '';
	if (!text.trim()) return { css: '', problems, failed: false };
	if (text.length > CUSTOM_CSS_MAX) {
		return { css: '', problems: [{ line: null, message: `Custom CSS is limited to ${CUSTOM_CSS_MAX.toLocaleString('en')} characters.` }], failed: true };
	}
	if (text.includes('<')) {
		const line = text.slice(0, text.indexOf('<')).split('\n').length;
		return { css: '', problems: [{ line, message: 'The "<" character is not allowed in custom CSS.' }], failed: true };
	}

	let root;
	try {
		root = postcss.parse(text);
	} catch (e) {
		const err = e as { line?: number; reason?: string; message: string };
		return { css: '', problems: [{ line: err.line ?? null, message: err.reason ?? err.message }], failed: true };
	}

	const scope = scopeSelector(campaignId);

	const checkDecl = (d: Declaration) => {
		const prop = d.prop.toLowerCase();
		const value = d.value.toLowerCase();
		if (BANNED_PROP.test(prop)) return `"${d.prop}" is not allowed.`;
		if (BANNED_VALUE.test(d.value)) return `"${d.prop}" uses url(), image(), escapes or script, which custom CSS cannot use.`;
		if (prop === 'position' && /\bfixed\b/.test(value)) return 'position: fixed is not allowed; it could cover the account controls.';
		if (prop === 'z-index') {
			const n = parseInt(value, 10);
			if (!Number.isNaN(n) && n > 40) return 'z-index above 40 is not allowed; it could cover menus and dialogs.';
		}
		return null;
	};

	const visit = (container: { nodes?: ChildNode[] }, insideRule: boolean) => {
		for (const node of [...(container.nodes ?? [])]) {
			if (node.type === 'comment') continue;
			if (node.type === 'decl') {
				if (!insideRule) {
					problems.push({ line: lineOf(node), message: `"${node.prop}" must be inside a rule, e.g. .ledger-card { ... }.` });
					node.remove();
					continue;
				}
				const why = checkDecl(node);
				if (why) {
					problems.push({ line: lineOf(node), message: why });
					node.remove();
				}
				continue;
			}
			if (node.type === 'atrule') {
				const at = node as AtRule;
				if (!ALLOWED_AT.has(at.name.toLowerCase())) {
					problems.push({ line: lineOf(node), message: `@${at.name} is not allowed. Use @media, @supports or @container.` });
					node.remove();
					continue;
				}
				if (BANNED_VALUE.test(at.params)) {
					problems.push({ line: lineOf(node), message: `@${at.name} condition is not allowed.` });
					node.remove();
					continue;
				}
				visit(at, insideRule);
				continue;
			}
			if (node.type === 'rule') {
				const rule = node as Rule;
				if (!insideRule) {
					const sels = rule.selectors.map((s) => scopeOne(s, scope)).filter(Boolean);
					if (!sels.length) {
						node.remove();
						continue;
					}
					rule.selectors = sels;
				}
				visit(rule, true);
				if (!rule.nodes?.length) node.remove();
			}
		}
	};
	visit(root, false);

	return { css: root.toString().trim(), problems, failed: false };
}
