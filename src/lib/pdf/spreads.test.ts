import { describe, expect, it } from 'vitest';
import { isPageLayout, nextRowStart, rowStart } from './spreads';

const starts = (layout: Parameters<typeof rowStart>[1]) => [1, 2, 3, 4, 5].map((n) => rowStart(n, layout));

describe('page layouts', () => {
	it('groups pages into rows', () => {
		expect(starts('single')).toEqual([1, 2, 3, 4, 5]);
		expect(starts('spread')).toEqual([1, 1, 3, 3, 5]);
		expect(starts('cover')).toEqual([1, 2, 2, 4, 4]);
	});

	it('finds the next row from either page of a row', () => {
		expect([1, 2, 3].map((n) => nextRowStart(n, 'single'))).toEqual([2, 3, 4]);
		expect([1, 2, 3].map((n) => nextRowStart(n, 'spread'))).toEqual([3, 3, 5]);
		expect([1, 2, 3].map((n) => nextRowStart(n, 'cover'))).toEqual([2, 4, 4]);
	});

	it('accepts only known layouts from storage', () => {
		expect(isPageLayout('cover')).toBe(true);
		expect(isPageLayout(undefined)).toBe(false);
		expect(isPageLayout('booklet')).toBe(false);
	});
});
