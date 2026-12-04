// A small, restricted expression language for property formulas.
//
//   {Level} * {Constitution}
//   floor({Level} / 3)
//   ceil(({Constitution} * {Level}) / 2)
//
// Numbers, {references}, + - * /, parentheses and the functions floor, ceil,
// round, min, max and abs. It is tokenised and parsed by hand into a tree and
// evaluated by walking that tree: no eval, no Function, no dynamic code.

export type FormulaErrorCode = 'syntax' | 'missing' | 'circular' | 'divzero' | 'type' | 'hidden';

export class FormulaError extends Error {
	constructor(
		public code: FormulaErrorCode,
		message: string
	) {
		super(message);
	}
}

export type Node =
	| { t: 'num'; v: number }
	| { t: 'ref'; name: string }
	| { t: 'neg'; e: Node }
	| { t: 'bin'; op: '+' | '-' | '*' | '/'; a: Node; b: Node }
	| { t: 'call'; fn: FnName; args: Node[] };

const FUNCTIONS = {
	floor: { min: 1, max: 1, fn: (a: number[]) => Math.floor(a[0]) },
	ceil: { min: 1, max: 1, fn: (a: number[]) => Math.ceil(a[0]) },
	round: { min: 1, max: 1, fn: (a: number[]) => Math.round(a[0]) },
	abs: { min: 1, max: 1, fn: (a: number[]) => Math.abs(a[0]) },
	min: { min: 1, max: 32, fn: (a: number[]) => Math.min(...a) },
	max: { min: 1, max: 32, fn: (a: number[]) => Math.max(...a) }
} as const;
type FnName = keyof typeof FUNCTIONS;

const MAX_LENGTH = 500;
const MAX_DEPTH = 40;

type Token = { t: 'num'; v: number } | { t: 'ref'; name: string } | { t: 'id'; name: string } | { t: 'op'; v: string };

function tokenize(src: string): Token[] {
	if (src.length > MAX_LENGTH) throw new FormulaError('syntax', `Keep formulas under ${MAX_LENGTH} characters.`);
	const out: Token[] = [];
	let i = 0;
	while (i < src.length) {
		const ch = src[i];
		if (/\s/.test(ch)) {
			i++;
		} else if (/[0-9.]/.test(ch)) {
			const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
			if (!m) throw new FormulaError('syntax', `Unexpected "${ch}".`);
			out.push({ t: 'num', v: Number(m[1]) });
			i += m[1].length;
		} else if (ch === '{') {
			const close = src.indexOf('}', i);
			if (close < 0) throw new FormulaError('syntax', 'A { has no matching }.');
			const name = src.slice(i + 1, close).trim();
			if (!name) throw new FormulaError('syntax', 'Empty {} reference.');
			out.push({ t: 'ref', name });
			i = close + 1;
		} else if (/[a-z]/i.test(ch)) {
			const m = /^[a-z]+/i.exec(src.slice(i))!;
			out.push({ t: 'id', name: m[0].toLowerCase() });
			i += m[0].length;
		} else if ('+-*/(),'.includes(ch)) {
			out.push({ t: 'op', v: ch });
			i++;
		} else {
			throw new FormulaError('syntax', `"${ch}" is not allowed in a formula.`);
		}
	}
	return out;
}

/** Parse a formula into a tree, or throw a FormulaError. */
export function parseFormula(src: string): Node {
	const toks = tokenize(src);
	let pos = 0;
	const peek = () => toks[pos];
	const isOp = (v: string) => peek()?.t === 'op' && (peek() as { v: string }).v === v;
	const expect = (v: string) => {
		if (!isOp(v)) throw new FormulaError('syntax', `Expected "${v}".`);
		pos++;
	};

	function expr(depth: number): Node {
		if (depth > MAX_DEPTH) throw new FormulaError('syntax', 'The formula nests too deeply.');
		let left = term(depth);
		while (isOp('+') || isOp('-')) {
			const op = (toks[pos++] as { v: '+' | '-' }).v;
			left = { t: 'bin', op, a: left, b: term(depth) };
		}
		return left;
	}
	function term(depth: number): Node {
		let left = unary(depth);
		while (isOp('*') || isOp('/')) {
			const op = (toks[pos++] as { v: '*' | '/' }).v;
			left = { t: 'bin', op, a: left, b: unary(depth) };
		}
		return left;
	}
	function unary(depth: number): Node {
		if (isOp('-')) {
			pos++;
			return { t: 'neg', e: unary(depth + 1) };
		}
		if (isOp('+')) {
			pos++;
			return unary(depth + 1);
		}
		return atom(depth);
	}
	function atom(depth: number): Node {
		const tok = peek();
		if (!tok) throw new FormulaError('syntax', 'The formula ends too early.');
		pos++;
		if (tok.t === 'num') return { t: 'num', v: tok.v };
		if (tok.t === 'ref') return { t: 'ref', name: tok.name };
		if (tok.t === 'op' && tok.v === '(') {
			const e = expr(depth + 1);
			expect(')');
			return e;
		}
		if (tok.t === 'id') {
			if (!(tok.name in FUNCTIONS)) throw new FormulaError('syntax', `Unknown function "${tok.name}". Use floor, ceil, round, min, max or abs.`);
			const fn = tok.name as FnName;
			expect('(');
			const args: Node[] = [];
			if (!isOp(')')) {
				args.push(expr(depth + 1));
				while (isOp(',')) {
					pos++;
					args.push(expr(depth + 1));
				}
			}
			expect(')');
			const spec = FUNCTIONS[fn];
			if (args.length < spec.min || args.length > spec.max) throw new FormulaError('syntax', `${fn}() takes ${spec.min === spec.max ? spec.min : `${spec.min} or more`} value${spec.max === 1 ? '' : 's'}.`);
			return { t: 'call', fn, args };
		}
		throw new FormulaError('syntax', `Unexpected "${tok.t === 'op' ? tok.v : ''}".`);
	}

	const tree = expr(0);
	if (pos < toks.length) throw new FormulaError('syntax', 'Unexpected text after the formula.');
	return tree;
}

/** Names referenced by a formula (or an empty list when it does not parse). */
export function references(src: string): string[] {
	try {
		const names: string[] = [];
		const walk = (n: Node) => {
			if (n.t === 'ref') names.push(n.name);
			else if (n.t === 'neg') walk(n.e);
			else if (n.t === 'bin') (walk(n.a), walk(n.b));
			else if (n.t === 'call') n.args.forEach(walk);
		};
		walk(parseFormula(src));
		return names;
	} catch {
		return [];
	}
}

export type Resolved = number | string;

/**
 * Evaluate a tree. `resolve` returns the value of a reference or throws a
 * FormulaError (missing, circular, hidden). A formula that is a single
 * reference may return text (e.g. {name}); arithmetic needs numbers.
 */
export function evaluate(node: Node, resolve: (name: string) => Resolved): Resolved {
	const num = (n: Node): number => {
		const v = evaluate(n, resolve);
		if (typeof v === 'number') return v;
		const parsed = Number(v);
		if (v.trim() !== '' && Number.isFinite(parsed)) return parsed;
		throw new FormulaError('type', `"${v}" is not a number.`);
	};
	switch (node.t) {
		case 'num':
			return node.v;
		case 'ref':
			return resolve(node.name);
		case 'neg':
			return -num(node.e);
		case 'bin': {
			const a = num(node.a);
			const b = num(node.b);
			if (node.op === '/' && b === 0) throw new FormulaError('divzero', 'Division by zero.');
			const v = node.op === '+' ? a + b : node.op === '-' ? a - b : node.op === '*' ? a * b : a / b;
			if (!Number.isFinite(v)) throw new FormulaError('type', 'The result is too large.');
			return v;
		}
		case 'call':
			return FUNCTIONS[node.fn].fn(node.args.map(num));
	}
}

/** Round away floating-point noise for display (0.1 + 0.2 → 0.3). */
export function tidyNumber(n: number): number {
	return Math.round(n * 1e9) / 1e9;
}
