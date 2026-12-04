import { doc } from '#lib/richtext';
import type { Art, CalendarDetail, CampaignTheme, DirectoryCategory, EmblemArt, EntryKind, EntryPlace, GmNote, HomeBlock, HomeBlockType, HomeRow, HomepageLayout, PortraitArt, SceneArt, Visibility, WorldDirectory } from '#lib/types';
import { COVER_PRESETS } from '#lib/covers';
import type { Pre8, Pre8Campaign } from './worldify';
import type { Entry as Entry8 } from '#lib/types';

// Written in the version 7 shape; ./worldify adds worlds (data version 8).
type Entry = Pre8<Entry8>;
type Campaign = Pre8Campaign;
import { newBlock } from '#lib/home/registry';
import { applyPreset } from '#lib/theme-presets';
import { defaultTheme } from '#lib/theme';

// The fourth demo campaign shows the World presentation layout: a published
// homepage built from blocks, a nested world directory, a calendar with
// events, and the richer text features (tables, callouts, spoilers,
// columns). All names, lore and artwork are invented for this project.

const MIN = 60_000;
const C = 'c-cinder-atlas';
const CAL = 'ca-cal';
const TODAY = 2210;

const emblem = (field: string[], division: EmblemArt['division'], charge: EmblemArt['charge'], chargeColor: string): EmblemArt => ({ type: 'emblem', field, division, charge, chargeColor });
const scene = (preset: SceneArt['preset'], sky: [string, string], far: string, mid: string, near: string, sun: string, seed?: string): SceneArt => ({ type: 'scene', preset, sky, far, mid, near, sun, seed });
const portrait = (p: Omit<PortraitArt, 'type'>): PortraitArt => ({ type: 'portrait', ...p });

interface Draft {
	id: string;
	kind: EntryKind;
	name: string;
	summary: string;
	body?: string;
	visibility?: Visibility;
	image?: Art;
	tags?: string[];
	ago: number;
	by?: string;
	extra?: Partial<Entry>;
}

const atlasCal: CalendarDetail = {
	months: ['Kindling', 'Cinderfall', 'Greenash', 'Tidewake', 'Highsmoke', 'Basalt', 'Embertide', 'Pumice', 'Lowlight', 'Coldvent'].map((name) => ({ name, days: 36 })),
	weekdays: ['Firstvent', 'Lavaday', 'Saltday', 'Kelpday', 'Rest'],
	yearAtEpoch: 412,
	dayOfYearAtEpoch: 0,
	weekdayAtEpoch: 0,
	format: '{day} {month}, {year} of the Atlas',
	era: 'Years of the Atlas'
};

const ev = (id: string, name: string, delta: number, summary: string, tags: string[] = [], visibility: Visibility = 'members'): Draft => ({
	id,
	kind: 'event',
	name,
	summary,
	tags,
	visibility,
	ago: 60 * 24 * 3 + Math.abs(delta) * 5,
	extra: { event: { day: TODAY + delta, calendarIds: [CAL] } }
});

const drafts: Draft[] = [
	{
		id: 'ca-atlas',
		kind: 'article',
		name: 'The Cinder Atlas',
		summary: 'A living map of an archipelago whose islands rise and sink every generation, and the guild that keeps it true.',
		image: scene('observatory', ['#1d1a2b', '#c2552d'], '#4a2f3a', '#2f2230', '#18131c', '#ffb36b', 'atlas'),
		tags: ['primer', 'lore'],
		ago: 60 * 24 * 9,
		body: `The Sundered Reach is a chain of volcanic islands that never holds still. New land rises from the sea in a season; old harbours sink in a night. The **Cinder Atlas** is the only map anyone trusts, redrawn each year by the [[ca-guild|Guild of Cartographers]].

:::callout lore Why the map matters
Whoever owns the newest page of the Atlas decides where ships can sail, where towns may be built and which islands can be taxed.
:::

## How the Atlas is made

- Survey crews sail out after each eruption season.
- Every new coastline is sworn to before the [[ca-assay|Assay Court]].
- The finished pages are sealed at [[ca-meridian|Meridian Spire]].

| Edition | Year | Islands charted |
| --- | --- | --- |
| First Atlas | 1 | 9 |
| The Ash Edition | 288 | 31 |
| Current | 418 | 47 |

> The sea is honest. Only the map lies.
> — Guild proverb`
	},
	{
		id: 'ca-ashfall',
		kind: 'article',
		name: 'The Long Ashfall',
		summary: 'The eruption season that buried three islands and made the Guild indispensable.',
		image: scene('canyon', ['#2a1d1d', '#d0703a'], '#5a3a2a', '#3a261c', '#1c120e', '#ffcf7a', 'ashfall'),
		tags: ['history', 'primer'],
		ago: 60 * 24 * 12,
		body: `In the year 288 the vents of the eastern chain erupted for nine months without pause.

:::columns
### What was lost
- Port Halvard
- The Saltglass Terraces
- Half of the eastern fleet
+++
### What was gained
- Eleven new islands
- The Guild's charter
- The habit of counting years by the Atlas
:::

:::spoiler The truth about the charter
The Guild signed its charter before the ashfall ended. Someone knew it was coming.
:::`
	},
	{
		id: 'ca-currents',
		kind: 'article',
		name: 'Fire and Salt: how magic works',
		summary: 'Heat drawn from the vents, bound with salt and spoken aloud.',
		image: emblem(['#2b1f2a', '#e8d7c0'], 'chevron', 'sun', '#e8d7c0'),
		tags: ['primer', 'magic'],
		ago: 60 * 24 * 5,
		body: `Vent-binders draw heat from living rock and hold it in salt. A pinch of charged salt can boil a kettle; a barrel can melt a harbour chain.

:::details Table rules for vent-binding
- A binder can hold one barrel of heat per level.
- Releasing heat near open water costs double.
:::`
	},
	{ id: 'ca-meridian', kind: 'location', name: 'Meridian Spire', summary: 'The basalt tower where every page of the Atlas is sealed.', image: scene('lighthouse', ['#1b2233', '#b9643c'], '#3a3848', '#262433', '#14121c', '#ffc47a', 'spire'), tags: ['guild'], ago: 60 * 6 },
	{ id: 'ca-port-sable', kind: 'location', name: 'Port Sable', summary: 'A harbour of black sand and white sails, built on an island only forty years old.', image: scene('harbor', ['#1f2a3a', '#e08a4a'], '#40404f', '#2a2a36', '#15151c', '#ffd28a', 'sable'), tags: ['harbour'], ago: 60 * 30 },
	{ id: 'ca-glasswater', kind: 'location', name: 'The Glasswater Shoals', summary: 'Shallows where cooling lava meets the sea and the water steams for miles.', image: scene('river-city', ['#202838', '#c86b45'], '#3c3a48', '#29283a', '#16151f', '#ffbd7a', 'glass'), ago: 60 * 24 * 2 },
	{ id: 'ca-new-isle', kind: 'location', name: 'Isle Unnamed', summary: 'Rose from the sea eleven days ago. Three factions already claim it.', image: scene('canyon', ['#1f1a24', '#e06a3a'], '#4a3030', '#30201f', '#1a1210', '#ffb070', 'unnamed'), tags: ['contested'], ago: 60 * 2 },
	{ id: 'ca-guild', kind: 'faction', name: 'Guild of Cartographers', summary: 'Surveyors, notaries and sworn witnesses of new land.', image: emblem(['#2b2a3a', '#d8c9a8'], 'bordure', 'star', '#d8c9a8'), tags: ['guild'], ago: 60 * 24 },
	{ id: 'ca-assay', kind: 'faction', name: 'The Assay Court', summary: 'Judges who decide whether new land is real enough to tax.', image: emblem(['#3a2a2a', '#e8dcc2'], 'pale', 'key', '#e8dcc2'), ago: 60 * 24 * 3 },
	{ id: 'ca-saltborn', kind: 'faction', name: 'The Saltborn', summary: 'Islanders who refuse the Atlas and sail by the old songs.', image: emblem(['#1f3a3a', '#d8e6e2'], 'fess', 'wave', '#d8e6e2'), ago: 60 * 24 * 4 },
	{ id: 'ca-hollow-hand', kind: 'faction', name: 'The Hollow Hand', summary: 'GM only: a cabal inside the Guild that forges pages of the Atlas.', visibility: 'gm', image: emblem(['#1a1a1a', '#8a2a2a'], 'bend', 'key', '#e8c0b0'), ago: 60 * 24 * 7 },
	{
		id: 'ca-veska',
		kind: 'character',
		name: 'Veska Ondraal',
		summary: 'Junior surveyor with a borrowed sextant and a stubborn streak.',
		image: portrait({ bg: ['#3a2a3a', '#c2683a'], skin: '#c98e62', hair: '#2a1a14', hairStyle: 'braid', eyes: '#3a2a1a', clothes: '#4a5a6a', collar: 'coat', mouth: 'smirk', hat: 'scarf', hatColor: '#a8442a' }),
		ago: 60 * 3,
		by: 'u-sam',
		extra: { character: { role: 'pc', title: 'Surveyor, third grade', affiliationId: 'ca-guild', playerId: 'u-sam' } }
	},
	{
		id: 'ca-tamsin',
		kind: 'character',
		name: 'Tamsin Rook',
		summary: 'Vent-binder and former smuggler who owes the Saltborn a ship.',
		image: portrait({ bg: ['#1f3a3a', '#d08a4a'], skin: '#7a4f36', hair: '#d8d0c8', hairStyle: 'crop', eyes: '#2a3a2a', clothes: '#6a3a2a', collar: 'coat', brow: 'heavy', mouth: 'stern', glasses: 'goggles' }),
		ago: 60 * 10,
		by: 'u-priya',
		extra: { character: { role: 'pc', title: 'Vent-binder', affiliationId: 'ca-saltborn', playerId: 'u-priya' } }
	},
	{
		id: 'ca-aldous',
		kind: 'character',
		name: 'Master Aldous Venn',
		summary: 'Keeper of the Spire, who has sealed forty editions of the Atlas.',
		image: portrait({ bg: ['#2b2a3a', '#b8945a'], skin: '#e0b896', hair: '#e8e4dc', hairStyle: 'bald', eyes: '#3a3a5a', clothes: '#2a2a3a', collar: 'coat', beard: 'full', glasses: 'monocle' }),
		ago: 60 * 24 * 2,
		extra: { character: { role: 'npc', title: 'Keeper of the Spire', affiliationId: 'ca-guild' } }
	},
	{
		id: 'ca-mere',
		kind: 'character',
		name: 'Judge Corra Mere',
		summary: 'The Assay Court’s youngest judge, who has never yet ruled land unreal.',
		image: portrait({ bg: ['#3a2a2a', '#c0a070'], skin: '#a8714a', hair: '#1a1210', hairStyle: 'bun', eyes: '#2a1a10', clothes: '#5a1f1f', collar: 'coat', mouth: 'neutral', hat: 'circlet', hatColor: '#d8b050' }),
		ago: 60 * 24 * 4,
		extra: { character: { role: 'npc', title: 'Judge of the Assay', affiliationId: 'ca-assay' } }
	},
	{ id: CAL, kind: 'calendar', name: 'Years of the Atlas', summary: 'Ten thirty-six-day months named for the eruption seasons, five-day weeks.', image: emblem(['#2b1f2a', '#e8d7c0'], 'quarter', 'sun', '#e8d7c0'), ago: 60 * 24 * 30, extra: { calendar: atlasCal } },
	ev('ca-ev-rise', 'Isle Unnamed rises', -11, 'Steam on the horizon at dawn; land by dusk.', ['eruption']),
	ev('ca-ev-survey', 'Survey crews sail', -4, 'Every Guild ship leaves Port Sable on the same tide.', ['guild']),
	ev('ca-ev-hearing', 'Assay hearing on Isle Unnamed', 2, 'Judge Mere hears the three claims.', ['court']),
	ev('ca-ev-seal', 'Sealing of the 419th Atlas', 9, 'The new edition is sealed at Meridian Spire.', ['guild']),
	ev('ca-ev-forgery', 'The Hollow Hand swaps a page', 8, 'GM only: the night before the sealing.', ['guild'], 'gm'),
	{ ...ev('ca-ev-ashfall', 'The Long Ashfall begins', (288 - 412) * 360 - TODAY, 'Year 288: nine months of fire in the eastern chain.', ['history']), ago: 60 * 24 * 20 },
	{
		id: 'ca-s1',
		kind: 'session',
		name: 'Steam on the Horizon',
		summary: 'The party is hired to reach Isle Unnamed before the Assay hearing.',
		image: emblem(['#33475b', '#e6dccb'], 'plain', 'book', '#e6dccb'),
		ago: 60 * 24,
		extra: { session: { number: 1, playedOn: '2026-11-28' } },
		body: 'The party met at [[ca-port-sable]], took a Guild contract from [[ca-aldous]] and sailed through [[ca-glasswater]] toward [[ca-new-isle]].'
	}
];

// ---------- directory ----------

const cat = (id: string, parentId: string | null, name: string, icon: string, description: string, entryIds: string[] = [], autoKinds: EntryKind[] = [], autoTags: string[] = [], visibility: Visibility = 'members'): DirectoryCategory => ({ id, parentId, name, icon, description, entryIds, autoKinds, autoTags, visibility });

const directory: WorldDirectory = {
	enabled: true,
	title: 'The Atlas Index',
	showInSidebar: true,
	categories: [
		cat('cat-geo', null, 'Geography', 'globe', 'Islands, harbours and the shifting sea between them.'),
		cat('cat-islands', 'cat-geo', 'Islands and harbours', 'pin', 'Every charted place.', ['ca-new-isle'], ['location']),
		cat('cat-history', null, 'History', 'hourglass', 'Four centuries of fire and paperwork.', ['ca-ashfall', 'ca-atlas']),
		cat('cat-events', 'cat-history', 'Dated events', 'clock', 'Everything on the calendar.', [], ['event']),
		cat('cat-people', null, 'People', 'user', 'Who draws the map, and who refuses it.', [], ['character']),
		cat('cat-powers', null, 'Powers', 'flag', 'Guilds, courts and cabals.', [], ['faction']),
		cat('cat-magic', null, 'Fire and salt', 'settings', 'How heat becomes power.', ['ca-currents'], [], ['magic'])
	]
};

// ---------- homepage ----------

type Cell = HomeBlockType | [HomeBlockType, Partial<HomeBlock> & { settings?: Record<string, unknown> }];
function row(widths: number[], cols: Cell[][], opts: Partial<Pick<HomeRow, 'bleed' | 'space' | 'visibility'>> = {}): HomeRow {
	return {
		id: '',
		widths,
		columns: cols.map((cells) => ({ id: '', blocks: cells.map((c) => (Array.isArray(c) ? newBlock(c[0], c[1]) : newBlock(c))) })),
		visibility: opts.visibility ?? 'members',
		bleed: !!opts.bleed,
		gap: 'medium',
		space: opts.space ?? 'medium',
		align: 'start'
	};
}

function homepageLayout(): HomepageLayout {
	const rows = [
		row([1], [[['banner', { settings: { author: 'A campaign by Inés Calder', buttons: [{ label: 'Read the primer', target: { type: 'entry', id: 'ca-atlas' }, style: 'primary' }, { label: 'Browse the Atlas Index', target: { type: 'page', page: 'directory' }, style: 'secondary' }] } }]]], { bleed: true, space: 'none' }),
		row([2, 1], [
			[
				'introduction',
				['worldPrimer', { settings: { leadId: 'ca-atlas', items: [{ entryId: 'ca-ashfall', label: 'History' }, { entryId: 'ca-currents', label: 'Magic' }, { entryId: 'ca-guild', label: 'Major faction' }] } }]
			],
			[
				['calendar', { settings: { calendarId: CAL } }],
				['callout', { title: 'GM notes', visibility: 'gm', settings: { tone: 'warning', heading: 'Before session 2', doc: 'The [[ca-hollow-hand]] swaps a page the night before the sealing. Plant a smudged coastline in the hearing.' } }],
				['randomEntry', { title: 'Wander the Reach', settings: { kinds: ['location', 'faction'], preview: false } }]
			]
		]),
		row([1], [[['heading', { settings: { text: 'The Reach', subtitle: 'Places, powers and people', ornament: 'flourish', align: 'center' } }]]], { space: 'large' }),
		row([1], [[['worldDirectory', {}]]]),
		row([1, 1], [
			[['characterPortraits', { title: 'The crew', settings: { source: 'role', role: 'pc' } }]],
			[['timeline', { title: 'Recent and coming days', settings: { calendarId: CAL, limit: 6 } }]]
		]),
		row([1, 1, 1], [
			[['entryGallery', { title: 'Powers of the Reach', settings: { source: 'kind', kinds: ['faction'], variant: 'compact', columns: 1, limit: 4 } }]],
			[['quote', { showTitle: false, settings: { text: 'The sea is honest. Only the map lies.', cite: 'Guild proverb', style: 'framed' } }]],
			[['map', { title: 'Map of the Reach' }]]
		]),
		row([1], [[['recentUpdated', { settings: { variant: 'standard', limit: 4, columns: 4 } }]]])
	];
	rows.forEach((r, i) => {
		r.id = `r${i + 1}`;
		r.columns.forEach((c, j) => {
			c.id = `r${i + 1}c${j + 1}`;
			c.blocks.forEach((b, k) => (b.id = `r${i + 1}c${j + 1}b${k + 1}`));
		});
	});
	return { rows, spacing: 'comfortable', width: 'wide', preset: null };
}

export function cinderAtlas(now: number): { campaign: Campaign; entries: Entry[]; places: EntryPlace[]; notes: GmNote[]; theme: CampaignTheme } {
	const at = (ago: number) => new Date(now - ago * MIN).toISOString();
	const entries: Entry[] = drafts.map((d) => ({
		id: d.id,
		campaignId: C,
		kind: d.kind,
		name: d.name,
		summary: d.summary,
		body: doc(d.body ?? d.summary),
		visibility: d.visibility ?? 'members',
		deletedAt: null,
		image: d.image,
		tags: d.tags,
		createdAt: at(d.ago + 60 * 24 * 30),
		updatedAt: at(d.ago),
		updatedBy: d.by ?? 'u-ines',
		...d.extra
	}));
	const campaign: Campaign = {
		id: C,
		slug: 'cinder-atlas',
		name: 'The Cinder Atlas',
		tagline: 'An archipelago that will not hold still, and the guild that maps it.',
		intro:
			'The islands of the Sundered Reach rise and sink with every eruption season. The Guild of Cartographers redraws the Cinder Atlas each year, and whoever holds the newest page decides who may sail, settle and tax. The players are hired surveyors, racing to chart an island that appeared eleven days ago.',
		layout: 'world',
		sections: [
			{ id: 's-intro', type: 'intro', title: 'About this campaign', enabled: true },
			{ id: 's-feature', type: 'feature', title: 'Start here', enabled: true },
			{ id: 's-activity', type: 'activity', title: 'Recently edited', enabled: true }
		],
		navGroups: ['world', 'time', 'sessions'],
		coverPreset: 'red-canyon',
		cover: COVER_PRESETS['red-canyon'].art,
		accent: '#b5532a',
		featureId: 'ca-atlas',
		calendarIds: [CAL],
		currentDay: TODAY,
		members: [
			{ userId: 'u-ines', role: 'gm' },
			{ userId: 'u-sam', role: 'player' },
			{ userId: 'u-priya', role: 'player' }
		],
		homepage: { published: { layout: homepageLayout(), publishedAt: at(60 * 4), publishedBy: 'Inés Calder' }, drafts: [] },
		directory
	};
	const theme = applyPreset(defaultTheme(), 'dark-fantasy');
	return {
		campaign,
		entries,
		places: [
			{ entryId: 'ca-aldous', locationId: 'ca-meridian' },
			{ entryId: 'ca-mere', locationId: 'ca-port-sable' }
		],
		notes: [{ entryId: 'ca-aldous', text: 'Aldous suspects the Hollow Hand but needs proof he can show the Court.' }],
		theme: { campaignId: C, published: { theme, publishedAt: at(60 * 5), publishedBy: 'Inés Calder' }, history: [], drafts: [] }
	};
}
