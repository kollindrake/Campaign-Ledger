import { describe, expect, it } from 'vitest';
import { compactFigure, defaultFigure, figureFromForm, figureWidth, normalizeFigure, safeSourceUrl, sizedSources, thumbWidth } from './entry-figure';

const form = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.set(k, v);
	return f;
};

describe('entry figure settings', () => {
	it('defaults to an infobox picture, and a wide one for places', () => {
		expect(normalizeFigure(undefined, 'character').layout).toBe('left');
		expect(normalizeFigure(null, 'faction').layout).toBe('left');
		const place = normalizeFigure({}, 'location');
		expect(place.layout).toBe('full');
		expect(place.aspect).toBe('landscape');
	});

	it('keeps known values and drops unknown ones', () => {
		const f = normalizeFigure({ layout: 'right', size: 'huge', aspect: 'square', fit: 'contain', radius: 'blob', border: false, alt: '  An   elf ', evil: 1 }, 'article');
		expect(f.layout).toBe('right');
		expect(f.size).toBe('medium');
		expect(f.aspect).toBe('square');
		expect(f.fit).toBe('contain');
		expect(f.radius).toBe('theme');
		expect(f.border).toBe(false);
		expect(f.alt).toBe('An elf');
		expect('evil' in f).toBe(false);
	});

	it('only keeps http(s) source links', () => {
		expect(safeSourceUrl('javascript:alert(1)')).toBe('');
		expect(safeSourceUrl('data:text/html,x')).toBe('');
		expect(safeSourceUrl('https://example.com/art?id=1')).toBe('https://example.com/art?id=1');
		expect(normalizeFigure({ sourceUrl: 'javascript:alert(1)' }, 'character').sourceUrl).toBe('');
	});

	it('reads the editor form, checkboxes included', () => {
		const f = figureFromForm(form({ layout: 'center', size: 'large', aspect: 'portrait', fit: 'cover', focus: 'top', radius: 'round', alt: 'Wren', caption: 'At the quay', credit: 'A. Artist', sourceUrl: 'https://example.com', showCaption: 'on' }), 'character');
		if ('error' in f) throw new Error(f.error);
		expect(f).toMatchObject({ layout: 'center', size: 'large', aspect: 'portrait', focus: 'top', radius: 'round', border: false, showCaption: true, showCredit: false, credit: 'A. Artist' });
		expect(figureFromForm(form({ sourceUrl: 'ftp://x' }), 'character')).toEqual({ error: expect.stringContaining('http') });
		expect(figureFromForm(form({ alt: 'x'.repeat(400) }), 'character')).toHaveProperty('error');
	});

	it('stores only what differs from the defaults', () => {
		expect(compactFigure(defaultFigure('character'), 'character')).toBeNull();
		expect(compactFigure({ ...defaultFigure('character'), layout: 'right', caption: 'Hi' }, 'character')).toEqual({ layout: 'right', caption: 'Hi' });
	});

	it('asks for a copy sized to the layout, with a 2x one for sharp screens', () => {
		expect(thumbWidth(50)).toBe(96);
		expect(thumbWidth(5000)).toBe(1600);
		expect(figureWidth({ layout: 'left', size: 'small' })).toBeLessThan(figureWidth({ layout: 'full', size: 'small' }));
		const s = sizedSources('ninefold-tide', 'a'.repeat(32) + '.png', 300);
		expect(s.src).toBe(`/c/ninefold-tide/theme-assets/${'a'.repeat(32)}.png?w=320`);
		expect(s.srcset).toContain('?w=640 2x');
	});
});
