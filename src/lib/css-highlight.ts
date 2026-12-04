// A small CSS tokenizer for the Advanced CSS editor's syntax highlighting.
// It only colours text; the server's parser (theme-css.ts) decides what is valid.

export type TokenKind = 'comment' | 'string' | 'at' | 'selector' | 'property' | 'value' | 'number' | 'punct' | 'space';
export interface Token {
	kind: TokenKind;
	text: string;
}

export function tokenizeCss(src: string): Token[] {
	const out: Token[] = [];
	let i = 0;
	let depthInDecl = false; // inside { } and after a ':' on this declaration
	let braces = 0;
	const push = (kind: TokenKind, text: string) => {
		const last = out[out.length - 1];
		if (last && last.kind === kind && kind !== 'punct') last.text += text;
		else out.push({ kind, text });
	};
	while (i < src.length) {
		const ch = src[i];
		const rest = src.slice(i);
		if (rest.startsWith('/*')) {
			const end = src.indexOf('*/', i + 2);
			const j = end < 0 ? src.length : end + 2;
			push('comment', src.slice(i, j));
			i = j;
			continue;
		}
		if (ch === '"' || ch === "'") {
			let j = i + 1;
			while (j < src.length && src[j] !== ch && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
			push('string', src.slice(i, j + 1));
			i = j + 1;
			continue;
		}
		if (/\s/.test(ch)) {
			push('space', ch);
			i++;
			continue;
		}
		if (ch === '{') {
			braces++;
			depthInDecl = false;
			push('punct', ch);
			i++;
			continue;
		}
		if (ch === '}') {
			braces = Math.max(0, braces - 1);
			depthInDecl = false;
			push('punct', ch);
			i++;
			continue;
		}
		if (ch === ';') {
			depthInDecl = false;
			push('punct', ch);
			i++;
			continue;
		}
		if (ch === ':' && braces > 0 && !depthInDecl) {
			// a property's colon, unless this line opens a nested rule (e.g. a:hover {)
			const lineEnd = src.slice(i).search(/[;{}\n]/);
			const nextBrace = lineEnd >= 0 && src[i + lineEnd] === '{';
			if (!nextBrace) {
				depthInDecl = true;
				push('punct', ch);
				i++;
				continue;
			}
		}
		if (ch === '@') {
			const m = /^@[\w-]+/.exec(rest)!;
			push('at', m[0]);
			i += m[0].length;
			continue;
		}
		if (depthInDecl) {
			const n = /^-?\d*\.?\d+(%|[a-z]+)?/i.exec(rest);
			if (n) {
				push('number', n[0]);
				i += n[0].length;
				continue;
			}
			push('value', ch);
			i++;
			continue;
		}
		// selector or property name
		const lineAhead = src.slice(i).search(/[;{}]/);
		const isProp = braces > 0 && lineAhead >= 0 && src[i + lineAhead] !== '{';
		push(isProp ? 'property' : 'selector', ch);
		i++;
	}
	return out;
}
