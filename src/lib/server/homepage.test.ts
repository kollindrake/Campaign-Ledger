import { beforeEach, describe, expect, it } from 'vitest';
import { doc, normalizeDoc, plainText, toShorthand } from '#lib/richtext';
import { newBlock, normalizeSettings, safeUrl, videoEmbed, visibleFields } from '#lib/home/registry';
import { PRESETS, normalizeLayout, presetLayout, setRowColumns } from '#lib/home/layout';
import { normalizeDirectory, starterDirectory } from '#lib/home/directory';
import { applyPreset, exportTheme, importTheme, THEME_PRESETS } from '#lib/theme-presets';
import { defaultTheme, normalizeTheme, themeStylesheet } from '#lib/theme';
import { tokenizeCss } from '#lib/css-highlight';
import { realRoleIn, roleIn } from './access';
import { categoryEntries, directoryTree, visibleCategories } from './directory';
import { findVisibleBlock, publishedHomepage, randomPool, homeContext, resolveHomepage } from './homepage';
import { createSeed } from './seed';
import { renderDoc } from './views';
import { withPlayerPreview } from './view-mode';
import type { HomepageLayout, LedgerData } from '#lib/types';

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const camp = (slug: string) => data.campaigns.find((c) => c.slug === slug)!;
const NOW = Date.parse('2026-12-01T00:00:00Z');
beforeEach(() => {
	data = createSeed(NOW);
});

const blocksOf = (layout: { rows: { columns: { blocks: { type: string }[] }[] }[] }) => layout.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks));

describe('rich text', () => {
	const src = [
		'## Heading',
		'',
		'A **bold** _italic_ ++under++ ~~strike~~ `code` and [[ca-guild|the guild]].',
		'',
		'| A | B |',
		'| --- | --- |',
		'| 1 | 2 |',
		'',
		':::callout warning Careful',
		'Inside the callout.',
		':::',
		'',
		':::spoiler Hidden',
		'Secret text.',
		':::',
		'',
		':::columns',
		'Left',
		'+++',
		'Right',
		':::'
	].join('\n');

	it('parses the shorthand into structured nodes', () => {
		const d = doc(src);
		expect(d.content.map((n) => n.type)).toEqual(['heading', 'paragraph', 'table', 'callout', 'spoiler', 'columns']);
	});
	it('round-trips through the shorthand', () => {
		const d = doc(src);
		expect(doc(toShorthand(d))).toEqual(d);
	});
	it('drops unknown nodes and never keeps HTML', () => {
		const d = normalizeDoc({ type: 'doc', content: [{ type: 'script', content: [] }, { type: 'paragraph', content: [{ type: 'text', text: '<b>hi</b>' }] }, { type: 'image', attrs: { src: 'https://evil.example/x.png' } }] });
		expect(d.content).toHaveLength(1);
		// Angle brackets stay as literal text; the renderer never interprets markup.
		expect(plainText(d)).toBe('<b>hi</b>');
		expect(renderDoc(data, user('u-ines'), camp('long-spring'), d)[0].t).toBe('p');
	});
	it('splits a heading and the list under it without a blank line', () => {
		const d = doc('### Lost\n- Port Halvard\n- The Terraces\nAfterwards.');
		expect(d.content.map((n) => n.type)).toEqual(['heading', 'bulletList', 'paragraph']);
		const cols = doc(':::columns\n### A\n- one\n+++\n### B\n- two\n:::').content[0];
		expect(cols.type === 'columns' && cols.content.map((c) => c.content.map((n) => n.type))).toEqual([
			['heading', 'bulletList'],
			['heading', 'bulletList']
		]);
	});
	it('leaves spoilers out of plain text', () => {
		expect(plainText(doc(src))).not.toContain('Secret');
	});
});

describe('block registry', () => {
	it('fills defaults and clamps values', () => {
		const s = normalizeSettings('entryGallery', { columns: 99, limit: -4, variant: 'nope', extra: 'x' });
		expect(s.columns).toBe(5);
		expect(s.limit).toBe(1);
		expect(s.variant).toBe('standard');
		expect(s).not.toHaveProperty('extra');
	});
	it('shows only the fields that apply', () => {
		const keys = (src: string) => visibleFields('entryGallery', normalizeSettings('entryGallery', { source: src })).map((f) => f.key);
		expect(keys('kind')).toContain('kinds');
		expect(keys('kind')).not.toContain('tags');
		expect(keys('tag')).toContain('tags');
	});
	it('accepts only https media and known video hosts', () => {
		expect(safeUrl('javascript:alert(1)', 'audio')).toBe('');
		expect(safeUrl('http://example.com/a.mp3', 'audio')).toBe('');
		expect(safeUrl('https://example.com/a.mp3', 'audio')).toBe('https://example.com/a.mp3');
		expect(videoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.embed).toContain('youtube-nocookie.com');
		expect(videoEmbed('https://example.com/video')).toBeNull();
	});
});

describe('homepage layout', () => {
	it('builds every preset into a valid layout', () => {
		for (const p of PRESETS) {
			const l = presetLayout(p.id);
			expect(normalizeLayout(JSON.parse(JSON.stringify(l)))).toEqual(l);
		}
	});
	it('repairs bad input instead of failing', () => {
		const l = normalizeLayout({ rows: [{ widths: [1, 1, 1, 1, 1, 1], columns: [{ blocks: [{ type: 'nope' }, { type: 'richText' }] }] }, 'junk'], width: 'huge' });
		expect(l.rows).toHaveLength(1);
		expect(l.rows[0].columns.length).toBeLessThanOrEqual(4);
		expect(l.rows[0].columns.length).toBe(l.rows[0].widths.length);
		expect(blocksOf(l).map((b) => b.type)).toEqual(['richText']);
		expect(l.width).toBe('wide');
	});
	it('keeps blocks when a row loses columns', () => {
		const l = presetLayout('encyclopedia');
		const row = l.rows[1];
		const before = row.columns.flatMap((c) => c.blocks).length;
		const after = setRowColumns(row, [1]);
		expect(after.columns).toHaveLength(1);
		expect(after.columns[0].blocks).toHaveLength(before);
	});
	it('uses the encyclopedia preset until a GM publishes', () => {
		expect(publishedHomepage(camp('long-spring')).preset).toBe('encyclopedia');
	});
});

describe('homepage visibility', () => {
	const layout = (): HomepageLayout => ({
		spacing: 'comfortable',
		width: 'wide',
		preset: null,
		rows: [
			{ id: 'r1', widths: [1], bleed: false, gap: 'medium', space: 'medium', align: 'start', visibility: 'gm', columns: [{ id: 'c1', blocks: [newBlock('richText', { id: 'gmrow' })] }] },
			{
				id: 'r2',
				widths: [1, 1],
				bleed: false,
				gap: 'medium',
				space: 'medium',
				align: 'start',
				visibility: 'members',
				columns: [
					{ id: 'c2', blocks: [newBlock('callout', { id: 'gmblock', visibility: 'gm' }), newBlock('featuredEntry', { id: 'feat', settings: { entryId: 'ca-hollow-hand' } })] },
					{ id: 'c3', blocks: [newBlock('map', { id: 'map', settings: { file: 'a.webp', markers: [
						{ id: 'm1', x: 10, y: 10, label: 'Spire', entryId: 'ca-meridian', visibility: 'members' },
						{ id: 'm2', x: 20, y: 20, label: 'Secret', entryId: null, visibility: 'gm' },
						{ id: 'm3', x: 30, y: 30, label: 'Cabal', entryId: 'ca-hollow-hand', visibility: 'members' }
					] } })] }
				]
			}
		]
	});
	const ids = (v: ReturnType<typeof resolveHomepage>) => v.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks.map((b) => b.id)));

	it('shows the GM everything, marked as GM only', () => {
		const v = resolveHomepage(data, user('u-ines'), camp('cinder-atlas'), layout(), '2026-12-01');
		expect(ids(v)).toEqual(['gmrow', 'gmblock', 'feat', 'map']);
		expect(v.rows[0].gmOnly).toBe(true);
	});
	it('drops GM-only rows, blocks, markers and hidden entries for players', () => {
		const v = resolveHomepage(data, user('u-sam'), camp('cinder-atlas'), layout(), '2026-12-01');
		expect(ids(v)).toEqual(['feat', 'map']);
		const feat = v.rows[0].columns[0].blocks[0].view;
		expect(feat.type === 'featuredEntry' && feat.card).toBeNull();
		const map = v.rows[0].columns[1].blocks[0].view;
		expect(map.type === 'map' && map.markers.map((m) => m.label)).toEqual(['Spire']);
		expect(JSON.stringify(v)).not.toContain('ca-hollow-hand');
	});
	it('refuses to page or randomise from a GM-only block for players', () => {
		expect(findVisibleBlock(layout(), 'gmblock', false)).toBeNull();
		expect(findVisibleBlock(layout(), 'gmrow', false)).toBeNull();
		expect(findVisibleBlock(layout(), 'feat', false)?.id).toBe('feat');
	});
	it('only draws random entries the viewer can see', () => {
		const c = camp('cinder-atlas');
		const pool = randomPool(homeContext(data, user('u-sam'), c), newBlock('randomEntry', { settings: { kinds: ['faction'] } }));
		expect(pool.map((e) => e.id).sort()).toEqual(['ca-assay', 'ca-guild', 'ca-saltborn']);
	});
	it('renders the seeded world homepage without GM content for players', () => {
		const c = camp('cinder-atlas');
		const v = resolveHomepage(data, user('u-sam'), c, publishedHomepage(c), '2026-12-01');
		const text = JSON.stringify(v);
		expect(text).not.toContain('Hollow Hand');
		expect(text).not.toContain('swaps a page');
		expect(v.rows.length).toBeGreaterThan(4);
	});
});

describe('world directory', () => {
	it('breaks cycles and drops duplicate ids', () => {
		const d = normalizeDirectory({
			enabled: true,
			categories: [
				{ id: 'a', parentId: 'b', name: 'A' },
				{ id: 'b', parentId: 'a', name: 'B' },
				{ id: 'b', parentId: null, name: 'Duplicate' }
			]
		});
		expect(d.categories.map((c) => c.id)).toEqual(['a', 'b']);
		expect(d.categories.some((c) => c.parentId === null)).toBe(true);
	});
	it('keeps the starter set intact', () => {
		const s = starterDirectory();
		expect(normalizeDirectory(JSON.parse(JSON.stringify(s))).categories).toHaveLength(s.categories.length);
	});
	it('hides GM categories and hidden entries from players', () => {
		const c = camp('cinder-atlas');
		c.directory!.categories.push({ id: 'cat-secret', parentId: null, name: 'Secrets', icon: 'key', description: '', entryIds: ['ca-hollow-hand'], autoKinds: [], autoTags: [], visibility: 'gm' });
		expect(visibleCategories(c, user('u-sam')).map((x) => x.id)).not.toContain('cat-secret');
		expect(visibleCategories(c, user('u-ines')).map((x) => x.id)).toContain('cat-secret');
		const powers = directoryTree(data, user('u-sam'), c).find((n) => n.id === 'cat-powers')!;
		expect(powers.count).toBe(3);
		const gmPowers = directoryTree(data, user('u-ines'), c).find((n) => n.id === 'cat-powers')!;
		expect(gmPowers.count).toBe(4);
	});
	it('lists hand-picked entries before automatic ones, once each', () => {
		const c = camp('cinder-atlas');
		const islands = c.directory!.categories.find((x) => x.id === 'cat-islands')!;
		const list = categoryEntries(islands, data.entries.filter((e) => e.campaignId === c.id));
		expect(list[0].id).toBe('ca-new-isle');
		expect(new Set(list.map((e) => e.id)).size).toBe(list.length);
	});
});

describe('player preview', () => {
	it('makes a GM a player only inside the preview, for that campaign', () => {
		const c = camp('cinder-atlas');
		const other = camp('long-spring');
		const ines = user('u-ines');
		expect(roleIn(c, ines)).toBe('gm');
		withPlayerPreview([c.id], () => {
			expect(roleIn(c, ines)).toBe('player');
			expect(realRoleIn(c, ines)).toBe('gm');
			expect(roleIn(other, ines)).toBe('gm');
		});
		expect(roleIn(c, ines)).toBe('gm');
	});
});

describe('themes', () => {
	it('normalizes an old stored theme with the new fields', () => {
		const old = { ...defaultTheme() } as Record<string, unknown>;
		delete old.background;
		const t = normalizeTheme(old);
		expect(t.background.image).toBeNull();
		expect(t.shape.cardOpacity).toBe(100);
	});
	it('applies every preset and keeps images and custom CSS', () => {
		const base = defaultTheme();
		base.banner.image = 'abcdef0123456789.webp';
		base.banner.source = 'upload';
		base.customCss = '.ledger-home { color: red; }';
		for (const p of THEME_PRESETS) {
			const t = applyPreset(base, p.id);
			expect(t.banner.image).toBe('abcdef0123456789.webp');
			expect(t.customCss).toBe(base.customCss);
		}
	});
	it('exports without images and imports back', () => {
		const t = applyPreset(defaultTheme(), 'gothic');
		t.banner.image = 'abcdef0123456789.webp';
		t.banner.source = 'upload';
		const text = exportTheme(t, 'Mine');
		expect(text).not.toContain('abcdef0123456789');
		const back = importTheme(text, defaultTheme());
		expect('theme' in back && back.theme.colors.accent).toBe(t.colors.accent);
		expect(importTheme('{"format":"other"}', defaultTheme())).toHaveProperty('error');
		expect(importTheme('not json', defaultTheme())).toHaveProperty('error');
	});
	it('scopes every rule to the campaign', () => {
		const css = themeStylesheet('c-x', '#123456', applyPreset(defaultTheme(), 'sci-fi'), '', '/c/x/theme-assets');
		for (const rule of css.split('}').map((r) => r.trim()).filter((r) => r && !r.startsWith('@'))) {
			if (rule.includes('{')) expect(rule.split('{')[0]).toContain('[data-ledger-theme="c-x"]');
		}
	});
	it('tokenizes CSS without losing text', () => {
		const src = '/* c */ .ledger-home h2 { color: #fff; margin: 1rem 0; content: "x}" }\n@media (max-width: 600px) { a { b: c } }';
		const tokens = tokenizeCss(src);
		expect(tokens.map((t) => t.text).join('')).toBe(src);
		expect(tokens.find((t) => t.kind === 'comment')?.text).toBe('/* c */');
		expect(tokens.find((t) => t.kind === 'string')?.text).toBe('"x}"');
	});
});
