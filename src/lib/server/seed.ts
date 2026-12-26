import { rolesUpgrade } from './auth/roles-upgrade';
import { doc } from '#lib/richtext';
import type {
	Art,

	CalendarDetail,
	EmblemArt,
	Entry as Entry8,
	EntryKind,
	EntryPlace,
	GmNote,
	LedgerData,
	PortraitArt,
	SceneArt,
	User,
	Visibility
} from '#lib/types';
import { COVER_PRESETS } from '#lib/covers';
import { seedRelations } from './seed-relations';
import { seedWorldbuilding } from './seed-worldbuilding';
import { knowledgeUpgrade } from './knowledge';
import { worldify, type Pre8, type Pre8Campaign } from './worldify';

// Written in the version 7 shape; worldify adds worlds (data version 8).
type Entry = Pre8<Entry8>;
type Campaign = Pre8Campaign;
import { cinderAtlas } from './seed-world';

// Demo content for four original campaigns (the fourth is in seed-world.ts). All names, lore and artwork are
// invented for this project. Timestamps are relative to the moment the demo
// data is first written, so "edited 40 minutes ago" reads true on first run.

export { CURRENT_VERSION as SEED_VERSION } from './migrations';
import { CURRENT_VERSION, importsUpgrade } from './migrations';
import { identifiersUpgrade } from './identifiers-upgrade';
import { accountsUpgrade, gmRolesUpgrade, ownerUpgrade, securityUpgrade } from './auth/upgrade';
import { avatarsUpgrade, avatarSeedsUpgrade } from './avatars';
import { mapsUpgrade } from './maps/defaults';

const users: User[] = [
	{ id: 'u-ines', name: 'Inés Calder', handle: 'ines' },
	{ id: 'u-mira', name: 'Mira Kovács', handle: 'mira.k' },
	{ id: 'u-tibor', name: 'Tibor Balogh', handle: 'tbalogh' },
	{ id: 'u-dana', name: 'Dana Reyes', handle: 'dana' },
	{ id: 'u-sam', name: 'Sam Okafor', handle: 'samo' },
	{ id: 'u-priya', name: 'Priya Natarajan', handle: 'priya.n' },
	{ id: 'u-tomas', name: 'Tomás Ruiz', handle: 'truiz' },
	{ id: 'u-lee', name: 'Lee Chen', handle: 'leec' }
];

interface Draft {
	id: string;
	kind: EntryKind;
	name: string;
	summary: string;
	body?: string;
	visibility?: Visibility;
	image?: Art;
	tags?: string[];
	/** minutes before seeding that this entry was last edited */
	ago: number;
	by: string;
	extra?: Partial<Entry>;
}

const emblem = (field: string[], division: EmblemArt['division'], charge: EmblemArt['charge'], chargeColor: string): EmblemArt => ({
	type: 'emblem',
	field,
	division,
	charge,
	chargeColor
});

const scene = (preset: SceneArt['preset'], sky: [string, string], far: string, mid: string, near: string, sun: string, seed?: string): SceneArt => ({
	type: 'scene',
	preset,
	sky,
	far,
	mid,
	near,
	sun,
	seed
});

const portrait = (p: Omit<PortraitArt, 'type'>): PortraitArt => ({ type: 'portrait', ...p });

const MIN = 60_000;

function build(campaignId: string, drafts: Draft[], now: number): Entry[] {
	return drafts.map((d) => ({
		id: d.id,
		campaignId,
		kind: d.kind,
		name: d.name,
		summary: d.summary,
		body: doc(d.body ?? d.summary),
		visibility: d.visibility ?? 'members',
		deletedAt: null,
		image: d.image,
		tags: d.tags,
		createdAt: new Date(now - (d.ago + 60 * 24 * 30) * MIN).toISOString(),
		updatedAt: new Date(now - d.ago * MIN).toISOString(),
		updatedBy: d.by,
		...d.extra
	}));
}

// ---------------------------------------------------------------------------
// 1. The Long Spring — exploration layout, alternate history
// ---------------------------------------------------------------------------

function longSpring(now: number) {
	const c = 'c-long-spring';
	const drafts: Draft[] = [
		{
			id: 'ls-compact',
			kind: 'article',
			name: 'The Danubian Compact',
			summary: 'The 1849 treaty that turned a failed empire into eleven river republics, and the reason anything in this campaign happens.',
			image: scene('parliament', ['#2b3a55', '#d98b5f'], '#5a5470', '#3b3550', '#221f30', '#ffd59a', 'compact'),
			ago: 60 * 24 * 6,
			by: 'u-ines',
			body: `In our history the revolutions of 1848 were crushed within a year. In **the Long Spring** they were not. When the imperial army refused to march on Pest, the river cities signed a treaty of mutual recognition instead of surrender. That treaty is the **Danubian Compact**, and seventy-four years later it still decides who may sail, tax, print and vote along two thousand kilometres of river.

The Compact binds eleven republics, from the Free City of Ulm to the delta cantons, to three promises: the river belongs to no single state, every lock is open to every flag, and disputes go to the [[ls-wire]] rather than to war. A permanent body, the Danubian Commission, sends inspectors to enforce those promises. Your characters are those inspectors.

What matters at the table: the Compact is old, vague and constantly amended. Every republic reads it to its own advantage, and the clauses that govern railways, telegraphs and grain were added long after the founders died. The newest fight is over the [[ls-rail|Rail Charter]], which tries to extend river rights to the iron roads that now compete with the barges.

Three pressures are pulling at the Compact in 1923. The [[ls-hansa]] wants the northern ports to join and the southern cantons fear being outvoted. The [[ls-lamps]] claims the Commission has become a tool of the shipping houses. And the locks at [[ls-orsova]] have been closed twice this year "for repairs" that no inspector has been allowed to see.

If you only read one other entry, read [[ls-varga]]. She drafted half of the modern amendments and she is the person most likely to send you somewhere dangerous.`
		},
		{
			id: 'ls-rail',
			kind: 'article',
			name: 'Rail Charter, Clause Nine',
			summary: 'A disputed amendment to the Danubian Compact that would give railways the same open-access rights as the river.',
			image: scene('rail', ['#3a4a6b', '#e2a76f'], '#6e6a86', '#4d4763', '#262335', '#ffe2b0', 'rail9'),
			ago: 38,
			by: 'u-mira',
			body: `Clause Nine amends [[ls-compact|the Danubian Compact]] so that "any road of iron that crosses a Compact border shall be open to every flag on the terms of the river." Supporters say it simply finishes the founders' work. Opponents say it hands the shipping houses' old privileges to whoever owns the most locomotives.

**Edited after session 7:** the copy the inspectors recovered from the Vukovar barge has a different ninth clause from the copy filed with the [[ls-wire]]. The difference is one word, "every" against "any", and it decides whether the delta cantons can refuse Hanseatic trains.

Commissioner [[ls-varga]] has asked the inspectors to find out which text the delegates actually signed before the vote at [[ls-pest]].`
		},
		{
			id: 'ls-wire',
			kind: 'faction',
			name: 'The Wire Parliament',
			summary: 'Delegates from every Compact republic who debate and vote by telegraph without ever meeting in one room.',
			image: emblem(['#1f4e5f', '#f1e6cf'], 'fess', 'bell', '#c99a3c'),
			ago: 60 * 24,
			by: 'u-ines',
			body: `The Wire Parliament sits in eleven rooms at once. Each republic's delegates gather in their own capital and vote over a dedicated telegraph trunk that follows the river. Its debates are printed every morning as long paper strips that clerks call "the ribbon".

Because every vote travels through the relay at [[ls-pest]], whoever controls that tower can delay, reorder or quietly lose a message.`
		},
		{
			id: 'ls-lamps',
			kind: 'faction',
			name: 'Committee of Lamps',
			summary: 'Printers, lock-keepers and dockworkers who say the Compact has forgotten the people who keep the river running.',
			image: emblem(['#5a1f2b', '#e8c46a'], 'chevron', 'lamp', '#fbe7b0'),
			ago: 60 * 24 * 8,
			by: 'u-tibor',
			body: `The Committee began as a reading society for lock-keepers and grew into the loudest opposition on the river. Its pamphlets are printed at night and left in lock cabins along the whole Danube. It wants the Commission's inspectors elected rather than appointed.`
		},
		{
			id: 'ls-hansa',
			kind: 'faction',
			name: 'The Second Hansa',
			summary: 'A league of Baltic and North Sea ports that wants a seat under the Compact, and the rail lines to match.',
			image: emblem(['#2d3b6a', '#d7dde8'], 'quarter', 'wheel', '#f0c75a'),
			ago: 60 * 24 * 3,
			by: 'u-tibor',
			body: `Revived in 1871 by merchants in Lübeck and Danzig, the Second Hansa has the money of an empire and none of the borders. Its delegates lobby the [[ls-wire]] for Clause Nine because their trains can reach the Danube faster than any barge can reach the sea.`
		},
		{
			id: 'ls-pest',
			kind: 'location',
			name: 'Pest Signal Tower',
			summary: 'The telegraph relay where every Wire Parliament vote is received, copied and forwarded.',
			image: scene('observatory', ['#1c2440', '#5d4a7a'], '#3d3a5c', '#2c2a45', '#16152a', '#f6e3a1', 'pest'),
			ago: 60 * 30,
			by: 'u-ines',
			body: `A brick tower above the Pest embankment with a copper mast and forty clerks working in shifts. Every vote of the [[ls-wire]] passes through its relay room, where it is copied by hand before being forwarded downriver.`
		},
		{
			id: 'ls-orsova',
			kind: 'location',
			name: 'Orsova Locks',
			summary: 'The great locks of the Iron Gates gorge, closed twice this year for repairs nobody has been allowed to inspect.',
			image: scene('canyon', ['#41506b', '#c98d62'], '#6b5d6e', '#4a3e4f', '#2a2430', '#ffd3a0', 'orsova'),
			ago: 60 * 3,
			by: 'u-ines',
			body: `Where the Danube forces its way through the mountains, the Compact built a stair of seven locks. Whoever holds Orsova can stop the river trade between the upper republics and the delta for as long as they like.

The lock-master insists the closures were for a cracked gate. The inspectors noticed the "repair crew" wore Hanseatic railway badges.`
		},
		{
			id: 'ls-trieste',
			kind: 'location',
			name: 'Free Port of Trieste',
			summary: 'The Compact’s only sea gate, where river cargo meets the Adriatic.',
			image: scene('harbor', ['#3b6c8f', '#e9c08a'], '#7b8ea3', '#4d5d74', '#24303f', '#fff0c2', 'trieste'),
			ago: 60 * 24 * 2,
			by: 'u-mira',
			body: `Trieste joined the Compact in 1866 in exchange for a canal and a railway to the Danube. Its harbour board is the richest body in the Compact and the least interested in Clause Nine.`
		},
		{
			id: 'ls-varga',
			kind: 'character',
			name: 'Commissioner Ilona Varga',
			summary: 'Senior Commissioner of the Danube and author of half the modern amendments. Your patron, mostly.',
			image: portrait({ bg: ['#d6c3a5', '#8c6f57'], skin: '#e2b896', hair: '#7a7470', hairStyle: 'bun', eyes: '#4f6b5a', brow: 'arched', mouth: 'smirk', clothes: '#2f3b4c', trim: '#c9a24a', collar: 'high', mark: 'lines', glasses: 'monocle' }),
			ago: 60 * 5,
			by: 'u-tibor',
			extra: { character: { role: 'npc', title: 'Senior Commissioner', affiliationId: 'ls-wire' } },
			body: `Ilona Varga has served the Commission for thirty years and remembers when the [[ls-wire]] was three cables and a quarrel. She speaks four of the river languages and pretends not to speak the fifth.

She wants Clause Nine passed, but only in the text she wrote.`
		},
		{
			id: 'ls-radu',
			kind: 'character',
			name: 'Ștefan Radu',
			summary: 'River pilot who knows every shoal between Belgrade and the delta and sells that knowledge carefully.',
			image: portrait({ bg: ['#9bb3b0', '#4f6c70'], skin: '#c99272', hair: '#3a2a20', hairStyle: 'crop', eyes: '#5a3e2b', brow: 'heavy', mouth: 'neutral', mustache: 'thin', beard: 'stubble', hat: 'cap', hatColor: '#4a4f3b', clothes: '#6b4a32', collar: 'coat' }),
			ago: 60 * 24 * 5,
			by: 'u-mira',
			extra: { character: { role: 'npc', title: 'River pilot', affiliationId: 'ls-lamps' } },
			body: `Radu pilots barges through the Iron Gates at [[ls-orsova]]. He is a quiet member of the [[ls-lamps]] and the first to notice when a lock is closed for the wrong reasons.`
		},
		{
			id: 'ls-forgery',
			kind: 'article',
			name: 'The Ninth Clause Forgery',
			summary: 'GM only: who changed one word in the Rail Charter, and why.',
			visibility: 'gm',
			image: emblem(['#2a2a2a', '#7a1f1f'], 'bend', 'key', '#e8d9b0'),
			ago: 60 * 24 + 30,
			by: 'u-ines',
			body: `The relay clerk at [[ls-pest]] was paid by the [[ls-hansa]] to swap "every" for "any" in the filed copy of [[ls-rail]]. Varga knows, and is letting the inspectors find it themselves.`
		},
		{
			id: 'ls-s7',
			kind: 'session',
			name: 'The Barge at Vukovar',
			summary: 'The inspectors board a grain barge and find two copies of the same treaty.',
			image: emblem(['#33475b', '#e6dccb'], 'plain', 'book', '#e6dccb'),
			ago: 60 * 24 * 4,
			by: 'u-ines',
			extra: {
				session: {
					number: 7,
					playedOn: '2026-11-26',
					// GM-only: Varga's knowledge is a secret the players haven't earned yet.
					leftOpen: { clue: 'Who swapped the word in the filed copy of the Rail Charter?', knownById: 'ls-varga', followUpAtId: 'ls-pest', visibility: 'gm' }
				}
			},
			body: `The inspectors stopped a grain barge below Vukovar on a tip from [[ls-radu]]. In the captain's strongbox: a copy of [[ls-rail]] that did not match the filed text.`
		}
	];

	const campaign: Campaign = {
		id: c,
		slug: 'long-spring',
		name: 'The Long Spring',
		tagline: 'Europe, 1923. The revolutions never ended.',
		intro:
			'In this history the revolutions of 1848 won. Seventy-four years later Europe is a patchwork of river republics held together by treaties, telegraph wire and barge traffic. The players are inspectors of the Danubian Commission, sent wherever the Compact starts to fray.',
		layout: 'explore',
		sections: [
			{ id: 's-intro', type: 'intro', title: 'About this campaign', enabled: true },
			{ id: 's-feature', type: 'feature', title: 'Start here', enabled: true },
			{ id: 's-activity', type: 'activity', title: 'Recently edited', enabled: true },
			{ id: 's-last-session', type: 'last-session', title: 'Previously on', enabled: false }
		],
		navGroups: ['world', 'sessions'],
		coverPreset: 'dusk-river',
		cover: COVER_PRESETS['dusk-river'].art,
		accent: '#1f6a85',
		featureId: 'ls-compact',
		members: [
			{ userId: 'u-ines', role: 'gm' },
			{ userId: 'u-mira', role: 'player' },
			{ userId: 'u-tibor', role: 'player' }
		]
	};
	return { campaign, entries: build(c, drafts, now), places: [] as EntryPlace[], notes: [] as GmNote[] };
}

// ---------------------------------------------------------------------------
// 2. The Ninefold Tide — session layout, port-city fantasy, two calendars
// ---------------------------------------------------------------------------

const harborCal: CalendarDetail = {
	months: ['Thawmonth', 'Gullwing', 'Saltrise', 'Kelpmonth', 'Highwater', 'Longlight', 'Sunbrine', 'Brinefall', 'Mistmonth', 'Galemonth', 'Frostebb', 'Deepdark'].map((name) => ({ name, days: 30 })),
	weekdays: ['Ropeday', 'Netday', 'Sailday', 'Tideday', 'Lampday', 'Restday'],
	yearAtEpoch: 1195,
	dayOfYearAtEpoch: 140,
	weekdayAtEpoch: 0,
	format: '{day} {month} {year} H.R.',
	era: 'Harbor Reckoning'
};

const templeCal: CalendarDetail = {
	months: ['Ember', 'Reed', 'Heron', 'Salt', 'Lantern', 'Bellflower', 'Ash', 'Pearl', 'Hollow'].map((name) => ({ name, days: 40 })),
	weekdays: ['Kindle', 'Hush', 'Toll', 'Bloom', 'Wane', 'Vigil', 'Mend', 'Still'],
	yearAtEpoch: 76,
	dayOfYearAtEpoch: 300,
	weekdayAtEpoch: 3,
	format: '{ordinal} of {month}, Bell-year {year}',
	era: 'Count of the Still Bell'
};

const TIDE_DAY = 4400;

function ninefoldTide(now: number) {
	const c = 'c-ninefold-tide';
	const ev = (id: string, name: string, delta: number, calendarIds: string[], summary: string, extra: Partial<Draft> = {}): Draft => ({
		id,
		kind: 'event',
		name,
		summary,
		ago: 60 * 24 * 2 + Math.abs(delta) * 7,
		by: 'u-ines',
		extra: { event: { day: TIDE_DAY + delta, calendarIds } },
		...extra
	});
	const H = 'nt-cal-harbor';
	const T = 'nt-cal-temple';
	const char = (id: string, name: string, title: string, affiliationId: string, p: Omit<PortraitArt, 'type'>, summary: string, body: string, ago: number, playerId?: string): Draft => ({
		id,
		kind: 'character',
		name,
		summary,
		body,
		image: portrait(p),
		ago,
		by: 'u-ines',
		extra: { character: { role: playerId ? 'pc' : 'npc', title, affiliationId, playerId } }
	});

	const drafts: Draft[] = [
		// calendars
		{ id: H, kind: 'calendar', name: 'Harbor Reckoning', summary: 'The port’s civil calendar: twelve thirty-day months named for the tides, six-day weeks.', ago: 60 * 24 * 40, by: 'u-ines', extra: { calendar: harborCal }, image: emblem(['#20384a', '#d8e2e6'], 'fess', 'anchor', '#f2efe6') },
		{ id: T, kind: 'calendar', name: 'Count of the Still Bell', summary: 'The temple calendar of Oss: nine forty-day months, eight-day weeks, years counted from the bell’s first casting.', ago: 60 * 24 * 40, by: 'u-ines', extra: { calendar: templeCal }, image: emblem(['#4a3a2a', '#e8dcc2'], 'bordure', 'bell', '#e8dcc2') },
		// events
		ev('nt-ev-wreck', 'Gullwrack wreck sighted', -9, [H], 'A sloop with no name goes down on the shoals.'),
		ev('nt-ev-press', 'Admiralty press-gang sweep', -6, [H], 'Captain Marr’s men take forty sailors from the Rope Market.'),
		ev('nt-ev-riot', 'Lamp-tax riot on the Quay', -2, [H], 'The harbor lamps go dark for a night.'),
		ev('nt-ev-muster', 'Tidewardens’ muster', 2, [H], 'Every warden reports to the Lamplit Quay at dawn.'),
		ev('nt-ev-bell', 'Night of the Drowned Bell', 3, [H, T], 'The sunken bell of old Oss rings at low tide. Both calendars mark it: the city as a festival, the temple as a vigil.'),
		ev('nt-ev-handoff', 'Smugglers’ handoff at Gullwrack', 5, [H], 'GM only: the Low Lantern meets an Admiralty cutter.', { visibility: 'gm' }),
		ev('nt-ev-springtide', 'Highest spring tide', 7, [H], 'The lower market floods to the knee.'),
		ev('nt-ev-wedding', 'Dunmore wedding', 12, [H], 'Iskra’s cousin marries into the Admiralty.'),
		ev('nt-ev-salt', 'Vigil of Salt', -11, [T], 'Monks pour salt on the abbey steps to keep the sea out.'),
		ev('nt-ev-hush', 'Teodor takes the Hush vow', -4, [T], 'Brother Teodor stops speaking until the bell is found.'),
		ev('nt-ev-recast', 'Bell recast at the Abbey', -1, [T], 'The new bell cracks on its first stroke.'),
		ev('nt-ev-heron', 'Feast of the Heron', 8, [T], 'The temple feeds anyone who brings a feather.'),
		ev('nt-ev-pilgrims', 'Pilgrim fleet arrives', 15, [T], 'Two hundred pilgrims and nowhere to put them.'),
		// factions
		{ id: 'nt-tide', kind: 'faction', name: 'The Tidewardens', summary: 'Callowmere’s harbor watch: lamplighters, rope-inspectors and reluctant constables.', ago: 60 * 24 * 9, by: 'u-ines', image: emblem(['#1d4a5c', '#e9e2cf'], 'pale', 'anchor', '#f6c453') },
		{ id: 'nt-sound', kind: 'faction', name: 'Guild of Soundings', summary: 'Chart-makers who sell the depth of every channel, and lie about a few.', ago: 60 * 24 * 12, by: 'u-ines', image: emblem(['#2f3d5c', '#c7d3e0'], 'bend', 'wheel', '#f0e2b8') },
		{ id: 'nt-bell', kind: 'faction', name: 'Order of the Still Bell', summary: 'Monks of Oss who keep the temple calendar and wait for the drowned bell to ring.', ago: 60 * 24 * 12, by: 'u-ines', image: emblem(['#4a3a2a', '#e8dcc2'], 'chevron', 'bell', '#f3e7c9') },
		{ id: 'nt-lantern', kind: 'faction', name: 'The Low Lantern', summary: 'A smuggling crew that runs cargo through the shoals by the light of one red lamp.', ago: 60 * 24 * 6, by: 'u-ines', image: emblem(['#2a1d1d', '#7a2323'], 'plain', 'lamp', '#ff8a5c') },
		{ id: 'nt-dunmore', kind: 'faction', name: 'House Dunmore', summary: 'Old money on the terraces, famous for duels and for losing them gracefully.', ago: 60 * 24 * 15, by: 'u-ines', image: emblem(['#5c1f2e', '#e7c7a1'], 'quarter', 'tower', '#f2d9a8') },
		{ id: 'nt-salt', kind: 'faction', name: 'Saltworks Collective', summary: 'Alchemists and brine-boilers who own the vats and half the city’s debts.', ago: 60 * 24 * 15, by: 'u-ines', image: emblem(['#3d4a3a', '#dfe6d3'], 'fess', 'gear', '#f0f0e0') },
		{ id: 'nt-admiralty', kind: 'faction', name: 'Admiralty of Callowmere', summary: 'The navy, the customs house and the press-gang, all wearing the same blue.', ago: 60 * 24 * 15, by: 'u-ines', image: emblem(['#1a2a4a', '#d9c27a'], 'bordure', 'wing', '#f4e3a6') },
		// locations
		{ id: 'nt-quay', kind: 'location', name: 'The Lamplit Quay', summary: 'The harbor front, lit by four hundred oil lamps that the Tidewardens refill every dusk.', ago: 60 * 24 * 2, by: 'u-ines', image: scene('harbor', ['#1d2b45', '#b8664a'], '#4a4a66', '#2d2f48', '#171a2b', '#ffc679', 'quay'), body: 'The harbor front, lit by four hundred oil lamps that the [[nt-tide]] refill every dusk. Most of the city’s business, legal and otherwise, happens within sight of the water.' },
		{ id: 'nt-observatory', kind: 'location', name: 'Saltglass Observatory', summary: 'A cliff-top dome where the Guild of Soundings charts the stars and the tides.', ago: 60 * 24 * 7, by: 'u-ines', image: scene('observatory', ['#141b35', '#3e4f7a'], '#2f3a5c', '#222a45', '#11152a', '#e8eefc', 'obs') },
		{ id: 'nt-abbey', kind: 'location', name: 'Bell Abbey of Oss', summary: 'A drowned town’s last temple, standing on stilts above the tide flats.', ago: 60 * 24 * 7, by: 'u-ines', image: scene('parliament', ['#5d6b7a', '#d8c7a6'], '#7f8593', '#5a5a6a', '#33333f', '#fff2cf', 'abbey') },
		{ id: 'nt-shoals', kind: 'location', name: 'Gullwrack Shoals', summary: 'Sandbars and wrecks outside the harbor mouth. Only fools and the Low Lantern sail them at night.', ago: 60 * 24 * 3, by: 'u-ines', image: scene('lighthouse', ['#0f1a2c', '#3b4d6e'], '#25324a', '#1a2438', '#0d1320', '#d6e4ff', 'shoals'), body: 'Sandbars and wrecks outside the harbor mouth. The old lighthouse has not been lit in a decade. Below the shoals lies [[nt-vault]], though few know it.' },
		{ id: 'nt-terraces', kind: 'location', name: 'Dunmore Terraces', summary: 'Stepped gardens and duelling lawns above the river mouth.', ago: 60 * 24 * 10, by: 'u-ines', image: scene('river-city', ['#6d7fa6', '#f0c79b'], '#8c90ad', '#5b5f7e', '#3a3c55', '#fff0d0', 'terr') },
		{ id: 'nt-ropes', kind: 'location', name: 'The Rope Market', summary: 'A covered market of rope-walks, net-menders and gossip.', ago: 60 * 24 * 4, by: 'u-ines', image: scene('harbor', ['#7a8fa8', '#e7cfa0'], '#8e9aac', '#5e6a7e', '#3a4352', '#fff4d4', 'ropes') },
		{ id: 'nt-vats', kind: 'location', name: 'The Brine Vats', summary: 'Steaming evaporation pools at the edge of the salt marsh.', ago: 60 * 24 * 11, by: 'u-ines', image: scene('canyon', ['#8a9a86', '#e4d9b4'], '#a2a88f', '#727a65', '#4a4f40', '#fff8dc', 'vats') },
		{ id: 'nt-fort', kind: 'location', name: 'Fort Gannet', summary: 'The Admiralty’s sea fort, guarding the harbor mouth.', ago: 60 * 24 * 13, by: 'u-ines', image: scene('lighthouse', ['#3c5674', '#c9a77f'], '#5c6b80', '#3d4a5e', '#242d3b', '#ffe3b0', 'fort') },
		{ id: 'nt-vault', kind: 'location', name: 'The Drowned Vault', summary: 'GM only: the flooded crypt where the old bell actually rests.', visibility: 'gm', ago: 60 * 24 * 1, by: 'u-ines', image: scene('canyon', ['#071019', '#1d3346'], '#132433', '#0e1b27', '#08111a', '#9fd6ff', 'vault') },
		// characters (the roster)
		char('nt-oriel', 'Oriel Fenwick', 'Harbormaster', 'nt-tide', { bg: ['#9fc2c6', '#46717a'], skin: '#efc6a8', hair: '#d8d4cc', hairStyle: 'bun', eyes: '#3d5f7a', brow: 'flat', mouth: 'stern', clothes: '#22344f', trim: '#d6b25e', collar: 'coat', mark: 'lines' },
			'Harbormaster of Callowmere for twenty years. Nothing docks without her ledger.',
			'Oriel Fenwick has kept the harbor ledger since before the riots, and she can tell a smuggled cask from its waterline. She commands the [[nt-tide]] from a cramped office on [[nt-quay]] and trusts nobody who arrived by sea in the last decade.', 60 * 24 * 2),
		char('nt-sabine', 'Sabine Okoro-Lisle', 'Cartographer', 'nt-sound', { bg: ['#c9b6dd', '#6d5891'], skin: '#7a4d34', hair: '#1b1412', hairStyle: 'curls', eyes: '#3a2418', brow: 'arched', mouth: 'smile', glasses: 'round', clothes: '#b98b2f', trim: '#5b3b12', collar: 'v', earring: true },
			'Chart-maker for the Guild of Soundings who maps the shoals by hand.',
			'Sabine charts the channels for the [[nt-sound]] from the dome of [[nt-observatory]]. Her maps of [[nt-shoals]] are the only honest ones in the city, which makes her popular with exactly the wrong people.', 60 * 24 * 1, 'u-dana'),
		char('nt-teodor', 'Brother Teodor Vane', 'Bell-monk', 'nt-bell', { bg: ['#d9cdb4', '#8e7c5c'], skin: '#d8a982', hair: '#5b3d26', hairStyle: 'bald', eyes: '#6a4a2a', brow: 'heavy', mouth: 'neutral', beard: 'full', hat: 'hood', hatColor: '#6b4f33', clothes: '#6b4f33', trim: '#c9a86a', collar: 'robe' },
			'A monk of the Still Bell under a vow of silence until the drowned bell is found.',
			'Teodor keeps the bell-ropes at [[nt-abbey]] for the [[nt-bell]]. Since taking the Hush vow he communicates by chalk slate, and his handwriting is atrocious.', 60 * 24 * 4),
		char('nt-mags', 'Mags Holloway', 'Smuggler captain', 'nt-lantern', { bg: ['#e2a58a', '#7a2f2a'], skin: '#f0c2a0', hair: '#b4441f', hairStyle: 'braid', eyes: '#2f6a4a', brow: 'arched', mouth: 'smirk', hat: 'tricorn', hatColor: '#2b2523', clothes: '#3b2a24', trim: '#c9a24a', collar: 'coat', mark: 'scar', earring: true },
			'Captain of the Low Lantern. Charming, scarred, and always three moves ahead.',
			'Mags runs the [[nt-lantern]] out of [[nt-shoals]]. She will smuggle anything except people, and she has a standing grudge against [[nt-marr]].', 60 * 40),
		char('nt-iskra', 'Iskra Dunmore', 'Duelist heir', 'nt-dunmore', { bg: ['#f0d1d6', '#9a4255'], skin: '#f3d2bf', hair: '#121318', hairStyle: 'bob', eyes: '#5e3a6e', brow: 'arched', mouth: 'neutral', hat: 'circlet', hatColor: '#9a2f45', clothes: '#7d1f33', trim: '#e6c27a', collar: 'high' },
			'Heir of House Dunmore, undefeated on the duelling lawn and bored by everything else.',
			'Iskra has fought eleven duels on [[nt-terraces]] and won all of them. She joined the party out of boredom and stayed because [[nt-sabine]] keeps beating her at cards.', 60 * 24 * 3, 'u-lee'),
		char('nt-pell', 'Pell the Younger', 'Courier', 'nt-tide', { bg: ['#f2dc94', '#b98a2e'], skin: '#e8b48c', hair: '#c4622d', hairStyle: 'crop', eyes: '#4f7a3a', brow: 'flat', mouth: 'smile', hat: 'cap', hatColor: '#3f5a3a', clothes: '#5b7a4a', trim: '#e8dcb5', collar: 'v', mark: 'freckles' },
			'A twelve-year-old runner who carries messages for the Tidewardens and hears everything.',
			'Pell runs messages for the [[nt-tide]] between the Quay and [[nt-ropes]]. If you want to know who argued with whom yesterday, ask Pell and bring a pastry.', 60 * 24 * 5),
		char('nt-wren', 'Wren Achterberg', 'Alchemist', 'nt-salt', { bg: ['#bde0c8', '#3f7a5f'], skin: '#f6dcc8', hair: '#efe6c8', hairStyle: 'swept', eyes: '#3e6f8a', brow: 'flat', mouth: 'smirk', glasses: 'goggles', clothes: '#3d4a3a', trim: '#b8c48a', collar: 'high', mark: 'tattoo' },
			'Brine-alchemist of the Saltworks Collective. Owns too many goggles.',
			'Wren distills lamp oil and worse at [[nt-vats]] for the [[nt-salt]]. Half the lamps on the Quay burn Wren’s oil, which is why they went dark during the riot.', 60 * 24 * 6),
		char('nt-marr', 'Captain Hollis Marr', 'Admiralty captain', 'nt-admiralty', { bg: ['#aab9d6', '#2e4470'], skin: '#6e4632', hair: '#d9d6d0', hairStyle: 'crop', eyes: '#2a1a12', brow: 'heavy', mouth: 'stern', mustache: 'handlebar', hat: 'beret', hatColor: '#1c2b4f', clothes: '#1c2b4f', trim: '#d9b65a', collar: 'armor' },
			'Commander of Fort Gannet and the press-gangs. Polite, patient, relentless.',
			'Marr commands [[nt-fort]] for the [[nt-admiralty]]. He has been hunting [[nt-mags]] for six years and has never once raised his voice.', 60 * 24 * 8),
		// sessions
		{ id: 'nt-s11', kind: 'session', name: 'The Rope Market Chase', summary: 'Pell is followed; the party gives chase through the rope-walks.', ago: 60 * 24 * 1, by: 'u-ines', extra: { session: { number: 11, playedOn: '2026-11-29', leftOpen: { clue: 'Who paid the stranger who tailed Pell through the rope-walks?', knownById: 'nt-pell', followUpAtId: 'nt-shoals', visibility: 'members' } } }, image: emblem(['#33475b', '#e6dccb'], 'plain', 'book', '#e6dccb') },
		{ id: 'nt-s12', kind: 'session', name: 'Before the Drowned Bell', summary: 'Prep notes for the festival night.', ago: 60 * 20, by: 'u-ines', extra: { session: { number: 12, playedOn: '2026-12-06' } }, image: emblem(['#33475b', '#e6dccb'], 'plain', 'book', '#e6dccb'), body: 'Next session opens on the [[nt-ev-bell]]. [[nt-mags]] wants the party at [[nt-shoals]] at low tide; [[nt-marr]] wants them anywhere else.' }
	];

	const places: EntryPlace[] = [
		['nt-oriel', 'nt-quay'],
		['nt-sabine', 'nt-observatory'],
		['nt-teodor', 'nt-abbey'],
		['nt-mags', 'nt-shoals'],
		['nt-iskra', 'nt-terraces'],
		['nt-pell', 'nt-ropes'],
		['nt-wren', 'nt-vats'],
		['nt-marr', 'nt-fort']
	].map(([entryId, locationId]) => ({ entryId, locationId }));

	const notes: GmNote[] = [
		{ entryId: 'nt-mags', text: 'Mags secretly informs for the Admiralty. Marr protects her by pretending to hunt her.' },
		{ entryId: 'nt-teodor', text: 'Teodor knows where the bell is. He took the vow so he would not have to lie about it.' }
	];

	const campaign: Campaign = {
		id: c,
		slug: 'ninefold-tide',
		name: 'The Ninefold Tide',
		tagline: 'A harbor city that keeps two calendars and one secret.',
		intro: 'Callowmere counts its days twice: once by the harbor’s tides and once by the bells of drowned Oss. Tonight both calendars point at the same low tide.',
		layout: 'session',
		sections: [
			{ id: 's-intro', type: 'intro', title: 'Tonight', enabled: true },
			{ id: 's-last-session', type: 'last-session', title: 'Previously on', enabled: true },
			{ id: 's-roster', type: 'roster', title: 'Who’s at the table', enabled: true, entryIds: ['nt-oriel', 'nt-sabine', 'nt-teodor', 'nt-mags', 'nt-iskra', 'nt-pell', 'nt-wren', 'nt-marr'] },
			{ id: 's-calendars', type: 'calendars', title: 'Two calendars, one day', enabled: true },
			{ id: 's-activity', type: 'activity', title: 'Recently edited', enabled: false }
		],
		navGroups: ['world', 'time', 'sessions'],
		coverPreset: 'night-lighthouse',
		cover: COVER_PRESETS['night-lighthouse'].art,
		accent: '#6a4c9c',
		calendarIds: [H, T],
		currentDay: TIDE_DAY,
		members: [
			{ userId: 'u-ines', role: 'gm' },
			{ userId: 'u-dana', role: 'player' },
			{ userId: 'u-lee', role: 'player' }
		]
	};
	return { campaign, entries: build(c, drafts, now), places, notes };
}

// ---------------------------------------------------------------------------
// 3. The Glass Prairie — directory layout, weird frontier
// ---------------------------------------------------------------------------

function glassPrairie(now: number) {
	const c = 'c-glass-prairie';
	const pc = (id: string, name: string, title: string, playerId: string, p: Omit<PortraitArt, 'type'>, summary: string, body: string, ago: number): Draft => ({
		id,
		kind: 'character',
		name,
		summary,
		body,
		image: portrait(p),
		ago,
		by: playerId,
		extra: { character: { role: 'pc', title, playerId, affiliationId: 'gp-company' } }
	});
	const ally = (id: string, name: string, title: string, p: Omit<PortraitArt, 'type'>, summary: string, ago: number, visibility: Visibility = 'members'): Draft => ({
		id,
		kind: 'character',
		name,
		summary,
		image: portrait(p),
		ago,
		by: 'u-ines',
		visibility,
		extra: { character: { role: 'ally', title } }
	});
	const sess = (n: number, name: string, playedOn: string, summary: string, ago: number): Draft => ({
		id: `gp-s${n}`,
		kind: 'session',
		name,
		summary,
		ago,
		by: 'u-ines',
		image: emblem(['#4a2f22', '#ead9bd'], 'plain', 'book', '#ead9bd'),
		extra: { session: { number: n, playedOn } }
	});

	const drafts: Draft[] = [
		{ id: 'gp-company', kind: 'faction', name: 'Lantern & Ledger Company', summary: 'A freight outfit that hauls water, salvage and rumor across the glass.', ago: 60 * 24 * 20, by: 'u-ines', image: emblem(['#7a3b1c', '#f0dfbf'], 'chevron', 'lamp', '#f7e7c4') },
		{ id: 'gp-flats', kind: 'location', name: 'Ostrander Flats', summary: 'Three hundred miles of fused glass that rings when the wind changes.', ago: 60 * 24 * 9, by: 'u-ines', image: scene('prairie', ['#f2b880', '#7d4b6e'], '#a46a73', '#6b4a5a', '#3b2a36', '#fff1c9', 'flats') },
		{ id: 'gp-sixwells', kind: 'location', name: 'Six Wells', summary: 'The last river town before the glass. Water costs more than whiskey.', ago: 60 * 24 * 12, by: 'u-ines', image: scene('river-city', ['#d9a46f', '#6d4a5e'], '#9a6e6e', '#6a4c58', '#3b2a33', '#ffe2a8', 'wells') },
		{ id: 'gp-cinder', kind: 'location', name: 'Cinder Bend', summary: 'A canyon where the star’s heat ran out and the glass turns back to stone.', ago: 60 * 24 * 14, by: 'u-ines', image: scene('canyon', ['#e8a47a', '#6e3d4b'], '#a2615e', '#7a4448', '#40252b', '#ffd7a0', 'cinder') },
		pc('gp-juniper', 'Juniper Ashby', 'Scout', 'u-dana', { bg: ['#f3d6a8', '#b8743e'], skin: '#e9b58f', hair: '#6b3e1f', hairStyle: 'long', eyes: '#4a6a3a', brow: 'arched', mouth: 'smile', hat: 'scarf', hatColor: '#b5462c', clothes: '#6d5134', trim: '#e5c79a', collar: 'v', mark: 'freckles' },
			'Reads the glass like a map. Hates walls.', 'Juniper grew up in a wind-engine crew and can tell from the ring of the glass how thick it is. She rides point for the [[gp-company]].', 60 * 6),
		pc('gp-cato', 'Cato Brightwater', 'Preacher-mechanic', 'u-sam', { bg: ['#c9d3e0', '#4b5d7a'], skin: '#5a3624', hair: '#1a1210', hairStyle: 'crop', eyes: '#2a1a10', brow: 'heavy', mouth: 'smile', beard: 'goatee', clothes: '#2b2b33', trim: '#e9e2d0', collar: 'high' },
			'Fixes engines and souls, in that order.', 'Cato preaches from the hood of the lead wagon and keeps its engine running with prayer and wire.', 60 * 24 * 2),
		pc('gp-rook', 'Rook', 'Glass-cutter', 'u-priya', { bg: ['#b9c7c0', '#3e5c52'], skin: '#b07a55', hair: '#0f0f12', hairStyle: 'mohawk', eyes: '#3a2a1a', brow: 'flat', mouth: 'stern', clothes: '#3a3f3a', trim: '#9fb5a5', collar: 'armor', mark: 'tattoo', earring: true },
			'Cuts salvage out of the fused glass. Does not give a family name.', 'Rook cuts doors into buried buildings for the [[gp-company]] and keeps the best shards for herself.', 60 * 24 * 3),
		pc('gp-zeke', 'Ezekiel “Zeke” Marlowe', 'Gunsmith', 'u-tomas', { bg: ['#e8c9a0', '#8a5a34'], skin: '#d6a27e', hair: '#8a8580', hairStyle: 'swept', eyes: '#3d5a7a', brow: 'heavy', mouth: 'smirk', mustache: 'handlebar', hat: 'tricorn', hatColor: '#4a3524', clothes: '#5a3e2a', trim: '#c9a46a', collar: 'coat', mark: 'lines' },
			'Retired lawman, active gunsmith, chronic storyteller.', 'Zeke rebuilt every rifle on the wagons and tells a different story about each.', 60 * 24 * 4),
		pc('gp-hester', 'Hester Quill', 'Surveyor', 'u-lee', { bg: ['#dcd2ea', '#6e5a8e'], skin: '#f1d0b5', hair: '#2a1d14', hairStyle: 'bob', eyes: '#5a4a2a', brow: 'arched', mouth: 'neutral', glasses: 'round', hat: 'beret', hatColor: '#5a3a6a', clothes: '#4b3d5c', trim: '#d9c8a6', collar: 'high' },
			'Company surveyor with a theodolite and a grudge against wrong maps.', 'Hester maps the safe routes across [[gp-flats]] and files them with the [[gp-company]] at [[gp-sixwells]].', 60 * 24 * 5),
		sess(1, 'The Glass Toll', '2026-09-12', 'The caravan pays a toll it did not owe, and the party finds out who set it.', 60 * 24 * 70),
		sess(2, 'Wind-Engine Down', '2026-09-26', 'A broken engine strands the wagons for three days.', 60 * 24 * 56),
		sess(3, 'Six Wells Runs Dry', '2026-10-10', 'Someone is draining the town’s wells by night.', 60 * 24 * 42),
		sess(4, 'The Buried Courthouse', '2026-10-24', 'Rook cuts into a building swallowed by the glass.', 60 * 24 * 28),
		sess(5, 'Deputy Fenn’s Offer', '2026-11-07', 'The law wants the party’s help, and their maps.', 60 * 24 * 14),
		sess(6, 'Cinder Bend', '2026-11-21', 'The glass ends. Something lives where it stops.', 60 * 24 * 7),
		ally('gp-marigold', 'Old Marigold', 'Wagon-master', { bg: ['#f2e0b8', '#a8823e'], skin: '#c48b62', hair: '#eeeae2', hairStyle: 'long', eyes: '#4a3a2a', brow: 'flat', mouth: 'smile', hat: 'scarf', hatColor: '#7a4a8a', clothes: '#6a4a2a', collar: 'robe', mark: 'lines' }, 'Runs the caravan. Has buried two husbands and one sheriff.', 60 * 24 * 9),
		ally('gp-fenn', 'Deputy Asa Fenn', 'Lawman of Six Wells', { bg: ['#c8d6d9', '#4a6a72'], skin: '#efc9a8', hair: '#c79a4a', hairStyle: 'crop', eyes: '#3a5a7a', brow: 'flat', mouth: 'neutral', beard: 'stubble', hat: 'cap', hatColor: '#5a4630', clothes: '#4a5a6a', trim: '#e6c35a', collar: 'coat' }, 'Honest, outgunned, and asking for help.', 60 * 24 * 13),
		ally('gp-crane', 'Dr. Odalys Crane', 'Field surgeon', { bg: ['#e0d0d8', '#7a4a62'], skin: '#8a5a3c', hair: '#2a1a14', hairStyle: 'bun', eyes: '#2a1a10', brow: 'arched', mouth: 'neutral', glasses: 'monocle', clothes: '#e9e1d4', trim: '#7a2f3a', collar: 'high' }, 'Patches up the party at cost price.', 60 * 24 * 16),
		ally('gp-nettie', 'Nettie Six-Wells', 'Well-keeper', { bg: ['#cfe3e8', '#3f7486'], skin: '#e6b994', hair: '#5a2e1a', hairStyle: 'braid', eyes: '#3a6a5a', brow: 'arched', mouth: 'smile', clothes: '#3f7486', trim: '#e6dcc0', collar: 'v', mark: 'freckles' }, 'Knows which wells are lying.', 60 * 24 * 18),
		ally('gp-kessler', 'Ward Kessler', 'Hidden benefactor', { bg: ['#3a3a44', '#15151c'], skin: '#d9b096', hair: '#2a2420', hairStyle: 'swept', eyes: '#7a2a2a', brow: 'heavy', mouth: 'smirk', clothes: '#1a1a20', trim: '#a8843a', collar: 'coat' }, 'GM only: the man paying for the party’s permits.', 60 * 24 * 10, 'gm')
	];

	const places: EntryPlace[] = [
		['gp-juniper', 'gp-flats'],
		['gp-cato', 'gp-sixwells'],
		['gp-rook', 'gp-cinder'],
		['gp-zeke', 'gp-sixwells'],
		['gp-hester', 'gp-sixwells'],
		['gp-fenn', 'gp-sixwells'],
		['gp-nettie', 'gp-sixwells']
	].map(([entryId, locationId]) => ({ entryId, locationId }));

	const campaign: Campaign = {
		id: c,
		slug: 'glass-prairie',
		name: 'The Glass Prairie',
		tagline: 'Frontier freight across a plain of fused glass.',
		intro:
			'Forty years ago a falling star turned the Ostrander plains to glass. Caravans now cross the shining flats under wind-engines, trading water, salvage and rumor between the last river towns. The party rides for the Lantern & Ledger Company and hauls whatever pays.',
		layout: 'directory',
		sections: [
			{ id: 's-intro', type: 'intro', title: 'The setting', enabled: true },
			{ id: 's-pcs', type: 'directory-characters', title: 'Player characters', enabled: true, characterRole: 'pc' },
			{ id: 's-sessions', type: 'directory-sessions', title: 'Sessions', enabled: true },
			{ id: 's-allies', type: 'directory-characters', title: 'Allies', enabled: true, characterRole: 'ally' },
			{ id: 's-last-session', type: 'last-session', title: 'Previously on', enabled: false }
		],
		navGroups: ['world', 'sessions'],
		coverPreset: 'glass-dusk',
		cover: COVER_PRESETS['glass-dusk'].art,
		accent: '#9a4a1f',
		members: [
			{ userId: 'u-ines', role: 'gm' },
			{ userId: 'u-dana', role: 'player' },
			{ userId: 'u-sam', role: 'player' },
			{ userId: 'u-priya', role: 'player' },
			{ userId: 'u-tomas', role: 'player' },
			{ userId: 'u-lee', role: 'player' }
		]
	};
	return { campaign, entries: build(c, drafts, now), places, notes: [{ entryId: 'gp-kessler', text: 'Kessler owns the company that set the Glass Toll.' }] as GmNote[] };
}

export function createSeed(now = Date.now()): LedgerData {
	const world = cinderAtlas(now);
	const parts = [longSpring(now), ninefoldTide(now), glassPrairie(now), world];
	const campaigns = parts.map((p) => p.campaign);
	for (const c of campaigns) if (!c.navGroups.includes('config')) c.navGroups = [...c.navGroups, 'config'];
	const base = parts.flatMap((p) => p.entries);
	const wb = seedWorldbuilding(base, now);
	const entries = [...base.map((e) => (e.calendar && wb.calendarPatches[e.id] ? { ...e, calendar: { ...e.calendar, ...wb.calendarPatches[e.id] } } : e)), ...wb.entries];
	// Built in the version 7 shape, then given worlds the same way stored data is upgraded.
	const seeded = avatarSeedsUpgrade(ownerUpgrade(securityUpgrade(mapsUpgrade(avatarsUpgrade(gmRolesUpgrade(accountsUpgrade(knowledgeUpgrade(worldify({
		version: 7,
		users,
		campaigns,
		entries,
		entryPlaces: parts.flatMap((p) => p.places),
		gmNotes: parts.flatMap((p) => p.notes),
		bookmarks: [],
		themes: [world.theme],
		relations: seedRelations(base, now),
		properties: wb.properties,
		propertyKits: wb.propertyKits,
		reminders: wb.reminders,
		timelineEras: wb.timelineEras,
		timelineElements: wb.timelineElements,
		webhooks: [],
		webhookDeliveries: []
	}, new Date(now).toISOString()), new Date(now).toISOString()) as never, new Date(now).toISOString()))), new Date(now).toISOString())))) as unknown as LedgerData;
	const named = identifiersUpgrade(importsUpgrade(seeded as unknown as Record<string, unknown>), new Date(now).toISOString(), { redirects: false });
	// new demo content has no history to migrate
	return { ...(rolesUpgrade(named as never, new Date(now).toISOString()) as unknown as LedgerData), version: CURRENT_VERSION, auditLog: [] };
}
