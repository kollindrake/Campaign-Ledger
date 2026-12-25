import type { HomeBlock, HomeBlockType, HomeColumn, HomepageLayout, HomePresetId, HomeRow } from '#lib/types';
import { BLOCK_MAP, newBlock, newId, normalizeSettings } from './registry';

// Homepage layouts: rows of columns of blocks. Shared by the server (validation,
// defaults) and the builder (presets, row templates).

export const MAX_ROWS = 40;
export const MAX_BLOCKS_PER_COLUMN = 12;
export const MAX_NESTED_BLOCKS = 8;

/** Nested column templates for a 'columns' block (always two or more). */
export const NESTED_TEMPLATES: { id: string; label: string; widths: number[] }[] = [
	{ id: '1-1', label: 'Two equal columns', widths: [1, 1] },
	{ id: '2-1', label: 'Wide and narrow', widths: [2, 1] },
	{ id: '1-2', label: 'Narrow and wide', widths: [1, 2] },
	{ id: '1-1-1', label: 'Three equal columns', widths: [1, 1, 1] },
	{ id: '1-1-1-1', label: 'Four equal columns', widths: [1, 1, 1, 1] }
];

export const ROW_TEMPLATES: { id: string; label: string; widths: number[] }[] = [
	{ id: '1', label: 'One column', widths: [1] },
	{ id: '1-1', label: 'Two equal columns', widths: [1, 1] },
	{ id: '2-1', label: 'Wide and narrow', widths: [2, 1] },
	{ id: '1-2', label: 'Narrow and wide', widths: [1, 2] },
	{ id: '3-1', label: 'Three quarters and one', widths: [3, 1] },
	{ id: '1-1-1', label: 'Three equal columns', widths: [1, 1, 1] },
	{ id: '1-2-1', label: 'Wide centre', widths: [1, 2, 1] },
	{ id: '1-1-1-1', label: 'Four equal columns', widths: [1, 1, 1, 1] }
];

const pick = <T extends string>(v: unknown, opts: readonly T[], fb: T): T => (opts.includes(v as T) ? (v as T) : fb);
const ID = /^[a-z0-9-]{1,80}$/i;

const widthOf = (v: unknown) => {
	const w = Number(v);
	return Number.isFinite(w) ? Math.min(6, Math.max(1, Math.round(w))) : 1;
};

/** Nested columns of a 'columns' block: 2-4 columns, no further nesting. */
function nestedColumns(b: Partial<HomeBlock>): { widths: number[]; columns: HomeColumn[] } {
	const raw: Partial<HomeColumn>[] = Array.isArray(b.columns) && b.columns.length >= 2 ? b.columns.slice(0, 4) : [{}, {}];
	const columns: HomeColumn[] = raw.map((c) => ({
		id: typeof c?.id === 'string' && ID.test(c.id) ? c.id : newId('c'),
		blocks: (Array.isArray(c?.blocks) ? c.blocks : [])
			.slice(0, MAX_NESTED_BLOCKS)
			.map((x) => normalizeBlock(x, true))
			.filter((x): x is HomeBlock => !!x)
	}));
	return { widths: columns.map((_, i) => widthOf(b.widths?.[i])), columns };
}

export function normalizeBlock(raw: unknown, nested = false): HomeBlock | null {
	const b = raw as Partial<HomeBlock> | null;
	if (!b || typeof b !== 'object' || !b.type || !(b.type in BLOCK_MAP)) return null;
	if (nested && b.type === 'columns') return null;
	const def = BLOCK_MAP[b.type];
	return {
		id: typeof b.id === 'string' && ID.test(b.id) ? b.id : newId('b'),
		type: b.type,
		title: typeof b.title === 'string' ? b.title.slice(0, 120) : def.title,
		showTitle: typeof b.showTitle === 'boolean' ? b.showTitle : def.showTitle,
		visibility: b.visibility === 'gm' ? 'gm' : 'members',
		showOn: pick(b.showOn, ['all', 'desktop', 'mobile'] as const, 'all'),
		collapsible: b.collapsible === true,
		startCollapsed: b.startCollapsed === true,
		settings: normalizeSettings(b.type, b.settings),
		...(b.type === 'columns' ? nestedColumns(b) : {})
	};
}

/** Every block in a layout, nested ones included, with the row it sits in. */
export function* allBlocks(layout: HomepageLayout): Generator<{ block: HomeBlock; row: HomeRow; parent: HomeBlock | null }> {
	for (const row of layout.rows)
		for (const c of row.columns)
			for (const block of c.blocks) {
				yield { block, row, parent: null };
				for (const nc of block.columns ?? []) for (const child of nc.blocks) yield { block: child, row, parent: block };
			}
}

export function normalizeRow(raw: unknown): HomeRow | null {
	const r = raw as Partial<HomeRow> | null;
	if (!r || typeof r !== 'object' || !Array.isArray(r.columns) || !r.columns.length) return null;
	const columns: HomeColumn[] = r.columns.slice(0, 4).map((c) => ({
		id: typeof c?.id === 'string' && ID.test(c.id) ? c.id : newId('c'),
		blocks: (Array.isArray(c?.blocks) ? c.blocks : [])
			.slice(0, MAX_BLOCKS_PER_COLUMN)
			.map((b) => normalizeBlock(b))
			.filter((b): b is HomeBlock => !!b)
	}));
	const widths = columns.map((_, i) => widthOf(r.widths?.[i]));
	return {
		id: typeof r.id === 'string' && ID.test(r.id) ? r.id : newId('r'),
		widths,
		columns,
		visibility: r.visibility === 'gm' ? 'gm' : 'members',
		...(r.public === true && r.visibility !== 'gm' ? { public: true } : {}),
		bleed: r.bleed === true,
		gap: pick(r.gap, ['none', 'small', 'medium', 'large'] as const, 'medium'),
		space: pick(r.space, ['none', 'small', 'medium', 'large'] as const, 'medium'),
		align: pick(r.align, ['start', 'stretch', 'center'] as const, 'start')
	};
}

/** Coerce anything into a valid layout. Block ids stay unique across the page. */
export function normalizeLayout(raw: unknown): HomepageLayout {
	const l = raw as Partial<HomepageLayout> | null;
	const rows = (Array.isArray(l?.rows) ? l!.rows : [])
		.slice(0, MAX_ROWS)
		.map(normalizeRow)
		.filter((r): r is HomeRow => !!r);
	const seen = new Set<string>();
	const unique = (x: { id: string }, prefix: string) => {
		if (seen.has(x.id)) x.id = newId(prefix);
		seen.add(x.id);
	};
	for (const r of rows) {
		unique(r, 'r');
		for (const c of r.columns) {
			unique(c, 'c');
			for (const b of c.blocks) {
				unique(b, 'b');
				for (const nc of b.columns ?? []) {
					unique(nc, 'c');
					for (const x of nc.blocks) unique(x, 'b');
				}
			}
		}
	}
	return {
		rows,
		spacing: pick(l?.spacing, ['compact', 'comfortable', 'airy'] as const, 'comfortable'),
		width: pick(l?.width, ['container', 'wide', 'full'] as const, 'wide'),
		preset: pick(l?.preset, ['encyclopedia', 'dashboard', 'adventure', 'archive', 'characters', 'blank'] as const, 'blank')
	};
}

// ---------- presets ----------

type Cell = HomeBlockType | [HomeBlockType, Partial<HomeBlock> & { settings?: Record<string, unknown> }];
type Spec = { widths: number[]; cols: Cell[][]; bleed?: boolean; space?: HomeRow['space'] };

const row = (spec: Spec): HomeRow => ({
	id: newId('r'),
	widths: spec.widths,
	columns: spec.cols.map((cells) => ({
		id: newId('c'),
		blocks: cells.map((c) => (Array.isArray(c) ? newBlock(c[0], c[1]) : newBlock(c)))
	})),
	visibility: 'members',
	bleed: !!spec.bleed,
	gap: 'medium',
	space: spec.space ?? 'medium',
	align: 'start'
});

export const PRESETS: { id: HomePresetId; label: string; description: string; build: () => HomeRow[] }[] = [
	{
		id: 'encyclopedia',
		label: 'World Encyclopedia',
		description: 'Lore first: banner, introduction, primer, directory and featured articles.',
		build: () => [
			row({ widths: [1], cols: [['banner']], bleed: true, space: 'none' }),
			row({ widths: [2, 1], cols: [['introduction', 'worldPrimer'], ['statistics', 'calendar', ['randomEntry', { settings: { preview: false } }]]] }),
			row({ widths: [1], cols: [['worldDirectory']] }),
			row({ widths: [1, 1], cols: [[['entryGallery', { title: 'Peoples and powers', settings: { source: 'kind', kinds: ['faction'], variant: 'horizontal', columns: 1, limit: 4 } }]], ['timeline']] }),
			row({ widths: [1], cols: [[['recentUpdated', { settings: { variant: 'standard', limit: 4 } }]]] })
		]
	},
	{
		id: 'dashboard',
		label: 'Campaign Dashboard',
		description: 'For running the game: last session, calendar, cast and recent edits.',
		build: () => [
			row({ widths: [1], cols: [['campaignHeader']], space: 'none' }),
			row({ widths: [2, 1], cols: [['previouslyOn', 'recentSessions'], ['calendar', 'upcomingEvents']] }),
			row({ widths: [1], cols: [[['characterPortraits', { title: 'At the table', settings: { source: 'role', role: 'pc' } }]]] }),
			row({ widths: [1, 1], cols: [['recentUpdated'], ['quickLinks']] })
		]
	},
	{
		id: 'adventure',
		label: 'Adventure Hub',
		description: 'Quests, characters and recent sessions around a featured story.',
		build: () => [
			row({ widths: [1], cols: [['banner']], bleed: true, space: 'none' }),
			row({ widths: [2, 1], cols: [[['featuredEntry', { title: 'The current quest' }]], ['previouslyOn']] }),
			row({ widths: [1], cols: [[['characterPortraits', { title: 'The company', settings: { source: 'role', role: 'pc' } }]]] }),
			row({ widths: [1, 1, 1], cols: [['recentSessions'], ['upcomingEvents'], [['randomEntry', { title: 'Side quest?', settings: { preview: true } }]]] })
		]
	},
	{
		id: 'archive',
		label: 'Historical Archive',
		description: 'Timelines, calendars and historical documents.',
		build: () => [
			row({ widths: [1], cols: [['campaignHeader']], space: 'none' }),
			row({ widths: [1], cols: [[['quote', { settings: { style: 'large' } }]]] }),
			row({ widths: [3, 1], cols: [[['timeline', { title: 'Chronicle', settings: { limit: 16 } }]], ['calendar', 'tableOfContents']] }),
			row({ widths: [1], cols: [[['entryList', { title: 'Documents and histories', settings: { source: 'kind', kinds: ['article'], variant: 'horizontal' } }]]] }),
			row({ widths: [1], cols: [['entryDirectory']] })
		]
	},
	{
		id: 'characters',
		label: 'Character Directory',
		description: 'Portraits first: the cast, their allies and their rivals.',
		build: () => [
			row({ widths: [1], cols: [['banner']], bleed: true, space: 'none' }),
			row({ widths: [1], cols: [[['characterPortraits', { title: 'Player characters', settings: { source: 'role', role: 'pc', variant: 'portrait' } }]]] }),
			row({ widths: [1], cols: [[['characterPortraits', { title: 'Allies and rivals', settings: { source: 'role', role: 'npc', variant: 'overlay' } }]]] }),
			row({ widths: [1, 1], cols: [[['entryGallery', { title: 'Factions', settings: { source: 'kind', kinds: ['faction'], variant: 'compact', columns: 1 } }]], ['statistics']] })
		]
	},
	{
		id: 'blank',
		label: 'Blank',
		description: 'One empty row to build from scratch.',
		build: () => [row({ widths: [1], cols: [[]] })]
	}
];

export function presetLayout(id: HomePresetId): HomepageLayout {
	const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
	return { rows: p.build(), spacing: 'comfortable', width: 'wide', preset: p.id };
}

/** Deep copy of a block with fresh ids (Duplicate). */
export function cloneBlock(b: HomeBlock): HomeBlock {
	const copy = { ...structuredClone(b), id: newId('b') };
	if (copy.columns) copy.columns = copy.columns.map((c) => ({ id: newId('c'), blocks: c.blocks.map(cloneBlock) }));
	return copy;
}

/** Change a 'columns' block's nested columns, keeping every block. */
export function setNestedColumns(b: HomeBlock, widths: number[]): void {
	const cols = b.columns ?? [];
	const next = widths.map((_, i) => cols[i] ?? { id: newId('c'), blocks: [] });
	for (const extra of cols.slice(widths.length)) next[next.length - 1].blocks.push(...extra.blocks);
	b.widths = [...widths];
	b.columns = next;
}

export function cloneRow(r: HomeRow): HomeRow {
	return { ...structuredClone(r), id: newId('r'), columns: r.columns.map((c) => ({ id: newId('c'), blocks: c.blocks.map(cloneBlock) })) };
}

/** Change a row's column count, moving blocks from removed columns into the last kept one. */
export function setRowColumns(r: HomeRow, widths: number[]): HomeRow {
	const cols = r.columns.slice(0, widths.length).map((c) => ({ ...c, blocks: [...c.blocks] }));
	for (const extra of r.columns.slice(widths.length)) cols[cols.length - 1].blocks.push(...extra.blocks);
	while (cols.length < widths.length) cols.push({ id: newId('c'), blocks: [] });
	return { ...r, widths: [...widths], columns: cols };
}
