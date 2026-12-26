import { describe, expect, it } from 'vitest';
import { Places, isPlace, parentOf, tabOf } from './places';

const base = '/c/tide';
const url = (p: string) => new URL(`http://x${base}${p}`);

describe('phone tabs', () => {
	it('puts every page under a tab', () => {
		expect(tabOf(base, base)).toBe('home');
		for (const p of ['/w', '/w/locations', '/e/pell', '/e/pell/edit', '/k/session', '/new']) expect(tabOf(base + p, base)).toBe('world');
		expect(tabOf(`${base}/rules/r1`, base)).toBe('rules');
		expect(tabOf(`${base}/configuration/general/campaign`, base)).toBe('more');
	});
	it('returns to the last page read, without its notices, and never to a form', () => {
		const p = new Places();
		p.remember(url('/e/pell?saved=1&mode=edit'), base, 240);
		p.remember(url('/e/pell/edit'), base, 0);
		p.remember(url('/new'), base, 0);
		expect(p.get('world')).toEqual({ href: `${base}/e/pell`, scroll: 240 });
		p.forget(url('/e/pell'), base);
		expect(p.get('world')).toBeNull();
		expect(isPlace(`${base}/e/pell/history`, base)).toBe(false);
	});
	it('knows the page above', () => {
		expect(parentOf(`${base}/w/locations`, base)).toBe(`${base}/w`);
		expect(parentOf(`${base}/w`, base)).toBe(base);
		expect(parentOf(`${base}/e/pell`, base, [{ slug: 'people' }, { slug: 'runners' }])).toBe(`${base}/w/runners`);
		expect(parentOf(`${base}/e/pell/edit`, base)).toBe(`${base}/e/pell`);
		expect(parentOf(`${base}/k/session`, base)).toBe(`${base}/w`);
		expect(parentOf(`${base}/configuration/users/roles`, base)).toBe(base);
	});
});
