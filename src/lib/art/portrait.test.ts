import { describe, expect, it } from 'vitest';
import { createSeed } from '#lib/server/seed';
import type { EmblemArt, PortraitArt, SceneArt } from '#lib/types';
import { artSvg, ownIds } from './index';

describe('DiceBear identicon portraits', () => {
	const seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	const portraits = seed.entries
		.filter((e): e is typeof e & { image: PortraitArt } => e.image?.type === 'portrait')
		.map((e) => ({ name: e.name, art: e.image }));

	it('renders deterministic DiceBear identicon SVGs with funky linear gradients on dark backgrounds', () => {
		const sample = portraits[0];
		const svgA = artSvg(sample.art, `Portrait of ${sample.name}`);
		const svgB = artSvg(sample.art, `Portrait of ${sample.name}`);

		expect(svgA).toBe(svgB);
		expect(svgA).toContain('viewBox="0 0 5 5"');
		expect(svgA).toContain('<linearGradient ');
		expect(svgA).toContain('fill="url(#id');
		expect(svgA).not.toContain('#ff00ff');
		expect(svgA).not.toContain('<metadata');

		// Verify background rect uses a dark hex color (low RGB luminance)
		const bgMatch = svgA.match(/<rect width="5" height="5" fill="#([0-9a-f]{6})"/i);
		expect(bgMatch).not.toBeNull();
		const hex = bgMatch![1];
		const r = parseInt(hex.slice(0, 2), 16);
		const g = parseInt(hex.slice(2, 4), 16);
		const b = parseInt(hex.slice(4, 6), 16);
		expect(Math.max(r, g, b)).toBeLessThan(48);
	});

	it('scopes gradient and mask IDs uniquely across distinct characters', () => {
		expect(portraits.length).toBeGreaterThan(5);
		const gradIds = new Set<string>();
		const maskIds = new Set<string>();
		const svgs = new Set<string>();

		for (const p of portraits) {
			const svg = artSvg(p.art, '');
			svgs.add(svg);
			const grad = svg.match(/<linearGradient id="([^"]+)"/);
			const mask = svg.match(/<clipPath id="([^"]+)"/);
			expect(grad).not.toBeNull();
			expect(mask).not.toBeNull();
			gradIds.add(grad![1]);
			maskIds.add(mask![1]);
		}

		expect(svgs.size).toBe(portraits.length);
		expect(gradIds.size).toBe(portraits.length);
		expect(maskIds.size).toBe(portraits.length);
	});

	it('keeps every reference inside a copy that was given its own ids', () => {
		for (const { image } of seed.entries) {
			if (!image) continue;
			const svg = artSvg(image, '');
			const [a, b] = ['one', 'two'].map((key) => ownIds(svg, key));
			const ids = (s: string) => [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
			const resolved = (s: string) => [...s.matchAll(/url\(#([^)]+)\)/g)].filter((m) => ids(s).includes(m[1])).length;
			expect(resolved(a)).toBe(resolved(svg));
			expect(ids(a).filter((id) => ids(b).includes(id))).toEqual([]);
		}
	});

	it('does not apply portrait face-zoom cropping to identicons', () => {
		const sample = portraits[0].art;
		const full = artSvg(sample, '', 'full');
		const face = artSvg(sample, '', 'face');
		expect(face).toBe(full);
		expect(face).toContain('viewBox="0 0 5 5"');
	});

	it('preserves accessible labels and decorative hidden attributes', () => {
		const sample = portraits[0].art;
		const labeled = artSvg(sample, 'Portrait of Mags & Crew');
		expect(labeled).toContain('role="img"');
		expect(labeled).toContain('aria-label="Portrait of Mags &amp; Crew"');
		expect(labeled).toContain('<title>Portrait of Mags &amp; Crew</title>');
		expect(labeled).not.toContain('aria-hidden="true"');

		const decorative = artSvg(sample, '');
		expect(decorative).toContain('aria-hidden="true"');
		expect(decorative).not.toContain('role="img"');
		expect(decorative).not.toContain('aria-label=""');
		expect(decorative).not.toContain('<title>');
	});

	it('leaves emblems and scenes unchanged', () => {
		const emblem = seed.entries.find((e) => e.image?.type === 'emblem')!.image as EmblemArt;
		const scene = seed.entries.find((e) => e.image?.type === 'scene')!.image as SceneArt;

		expect(artSvg(emblem, 'Faction emblem')).toContain('viewBox="0 0 100 100"');
		expect(artSvg(scene, 'Location scene')).toContain('viewBox="0 0 800 400"');
	});
});
