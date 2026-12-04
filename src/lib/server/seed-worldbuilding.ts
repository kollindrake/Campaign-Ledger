import { doc } from '#lib/richtext';
import { emptyConfig } from '#lib/properties';
import type {
	CalendarDetail,
	Entry as Entry8,
	EntryProperty as EntryProperty8,
	PropertyConfig,
	PropertyKit,
	Reminder as Reminder8,
	TimelineElement as TimelineElement8,
	TimelineEra as TimelineEra8
} from '#lib/types';
import type { Pre8 } from './worldify';

// Written in the version 7 shape; ./worldify adds worlds (data version 8).
type Entry = Pre8<Entry8>;
type EntryProperty = Omit<EntryProperty8, 'worldId' | 'campaignId'> & { campaignId: string };
type Reminder = Omit<Reminder8, 'worldId'>;
type TimelineElement = Omit<TimelineElement8, 'worldId' | 'campaignId'> & { campaignId: string };
type TimelineEra = Omit<TimelineEra8, 'worldId' | 'campaignId'> & { campaignId: string };

// Sample timelines, reminders, properties and property kits for the demo
// campaigns. Used by the seed and by the v6 -> v7 migration, which adds a row
// only when every entry it points at exists and isn't deleted, so a ledger
// with its own content gets empty tables.

export interface WorldbuildingSeed {
	entries: Entry[];
	properties: EntryProperty[];
	propertyKits: PropertyKit[];
	reminders: Reminder[];
	timelineEras: TimelineEra[];
	timelineElements: TimelineElement[];
	/** extra calendar settings for the demo calendars (moons, seasons, parent) */
	calendarPatches: Record<string, Partial<CalendarDetail>>;
}

const H = 'nt-cal-harbor';
const T = 'nt-cal-temple';
const NT = 'c-ninefold-tide';
const LS = 'c-long-spring';
const GP = 'c-glass-prairie';

const cfg = (type: PropertyConfig['type'], name: string, extra: Partial<PropertyConfig> = {}): PropertyConfig => ({ ...emptyConfig(type, name), ...extra });

const PREFIX: Record<string, string> = { [NT]: 'nt', [LS]: 'ls', [GP]: 'gp' };

function kits(campaignId: string, at: string): PropertyKit[] {
	const k = (id: string, name: string, description: string, entryKinds: PropertyKit['entryKinds'], properties: PropertyConfig[]): PropertyKit => ({
		id: `${PREFIX[campaignId]}-kit-${id}`,
		campaignId,
		name,
		description,
		entryKinds,
		properties,
		visibility: 'members',
		createdAt: at,
		updatedAt: at,
		updatedBy: 'u-ines'
	});
	return [
		k('pc', 'Player Character', 'Level, Constitution, hit points worked out from them, and a pinned HP tracker.', ['character'], [
			cfg('section', 'Vitals'),
			cfg('number', 'Level', { defaultValue: 1, min: '1', max: '20', pinned: true }),
			cfg('number', 'Constitution', { defaultValue: 10, min: '1', max: '30' }),
			cfg('formula', 'MaxHP', { formula: 'ceil(({Constitution} * {Level}) / 2)', description: 'Half of Constitution × Level, rounded up.' }),
			cfg('number', 'HP', { defaultValue: 5, min: '0', max: '{MaxHP}', pinned: true }),
			cfg('number', 'Armor', { defaultValue: 10 })
		]),
		k('npc', 'Non-Player Character', 'Disposition and a secret only the GM sees.', ['character'], [
			cfg('section', 'At the table'),
			cfg('dropdown', 'Disposition', { options: ['Friendly', 'Wary', 'Hostile'], defaultValue: 'Wary', pinned: true }),
			cfg('random', 'Loyalty', { random: '1-10', description: 'Rolled once when the kit is applied.' }),
			cfg('paragraph', 'Secret', { visibility: 'gm' })
		]),
		k('settlement', 'Settlement', 'Population, climate and elevation for towns and cities.', ['location'], [
			cfg('number', 'Population', { min: '0', pinned: true }),
			cfg('dropdown', 'Climate', { options: ['Temperate', 'Salt fog', 'Arid', 'Frozen'] }),
			cfg('number', 'Elevation', { description: 'Metres above the sea.' })
		]),
		k('org', 'Organization', 'Influence and wealth, rolled once for a new faction.', ['faction'], [
			cfg('random', 'Influence', { random: '1-10', pinned: true }),
			cfg('random', 'Wealth', { random: 'Poor, Modest, Comfortable, Rich' }),
			cfg('number', 'Membership', { min: '0' })
		]),
		k('weapon', 'Weapon', 'Weight, value, durability and a rarity roll for notable arms.', ['article'], [
			cfg('number', 'Weight', { description: 'Kilograms.' }),
			cfg('number', 'Value'),
			cfg('number', 'Durability', { defaultValue: 10, min: '0', max: '10' }),
			cfg('random', 'Rarity', { random: 'Common, Uncommon, Rare, Legendary' })
		])
	];
}

export function seedWorldbuilding(existing: Entry[], now = Date.now()): WorldbuildingSeed {
	const at = new Date(now - 60 * 24 * 3 * 60_000).toISOString();
	const has = (id: string) => existing.some((e) => e.id === id && !e.deletedAt);
	const campaignHas = (cid: string) => existing.some((e) => e.campaignId === cid && !e.deletedAt);

	const out: WorldbuildingSeed = { entries: [], properties: [], propertyKits: [], reminders: [], timelineEras: [], timelineElements: [], calendarPatches: {} };

	for (const cid of [NT, LS, GP]) if (campaignHas(cid)) out.propertyKits.push(...kits(cid, at));

	// ---------- timelines ----------
	const timeline = (id: string, campaignId: string, name: string, summary: string, type: string, relatedIds: string[], charge: 'bell' | 'rail'): Entry => ({
		id,
		campaignId,
		kind: 'timeline',
		name,
		summary,
		body: doc(summary),
		visibility: 'members',
		deletedAt: null,
		image: { type: 'emblem', field: charge === 'bell' ? ['#20384a', '#d8e2e6'] : ['#3b3550', '#e8d6b0'], division: 'bend', charge, chargeColor: '#f2efe6' },
		tags: ['history'],
		timeline: { type, relatedIds: relatedIds.filter(has) },
		createdAt: at,
		updatedAt: at,
		updatedBy: 'u-ines'
	});
	const era = (id: string, campaignId: string, timelineId: string, order: number, name: string, abbreviation: string, startYear: number | null, endYear: number | null, color: string, icon: string, description: string): TimelineEra => ({
		id,
		campaignId,
		timelineId,
		name,
		abbreviation,
		description,
		startYear,
		endYear,
		order,
		color,
		icon,
		visibility: 'members',
		sort: 'auto'
	});
	let n = 0;
	const el = (campaignId: string, timelineId: string, eraId: string, name: string, year: number | null, description: string, extra: Partial<TimelineElement> = {}): TimelineElement | null => {
		if (extra.entryId && !has(extra.entryId)) return null;
		return { id: `${timelineId}-el${++n}`, campaignId, timelineId, eraId, name, description, year, dateLabel: '', entryId: null, calendarDate: null, color: null, icon: null, visibility: 'members', order: n, createdAt: at, updatedAt: at, ...extra };
	};

	if (has(H) && has('nt-bell')) {
		const tl = 'nt-tl-chronicle';
		out.entries.push(timeline(tl, NT, 'Chronicle of Callowmere', 'Nine hundred years of the harbor city, from the drowning of Oss to tonight’s low tide.', 'City history', ['nt-bell', 'nt-admiralty', 'nt-abbey'], 'bell'));
		out.timelineEras.push(
			era('nt-era-oss', NT, tl, 0, 'The Drowning of Oss', 'DO', 1031, 1119, '#3f6f8a', 'bell', 'Old Oss stands on the headland until the sea takes it in a single winter night.'),
			era('nt-era-admiralty', NT, tl, 1, 'The Admiralty Years', 'AY', 1120, 1189, '#8a3a2a', 'anchor', 'The survivors build Callowmere on the ruins, and the Admiralty builds walls around them.'),
			era('nt-era-present', NT, tl, 2, 'The Lamplit Present', 'LP', 1190, null, '#b07a1f', 'flame', 'Gas lamps, guild charters and a city that keeps two calendars.')
		);
		out.timelineElements.push(
			...[
				el(NT, tl, 'nt-era-oss', 'The Still Bell is cast', 1031, 'The monks of Oss cast the great bell and start counting years from its first toll.', { entryId: 'nt-bell', icon: 'bell', color: '#3f6f8a' }),
				el(NT, tl, 'nt-era-oss', 'The night the sea came in', 1119, 'A storm tide drowns Oss. The bell is lost with the abbey; the monks swear it still rings at low water.', { dateLabel: 'Winter, 1119', entryId: 'nt-abbey', icon: 'wave', color: '#2b4a66' }),
				el(NT, tl, 'nt-era-admiralty', 'Fort Gannet raised', 1124, 'The first Admiralty fort guards the new harbor mouth.', { entryId: 'nt-fort', icon: 'tower' }),
				el(NT, tl, 'nt-era-admiralty', 'The Admiralty charter', 1150, 'The crown grants the Admiralty the right to press sailors in time of need. It has been a time of need ever since.', { entryId: 'nt-admiralty', icon: 'crown', color: '#8a3a2a' }),
				el(NT, tl, 'nt-era-admiralty', 'Dunmore buys the Terraces', 1172, 'House Dunmore buys the hillside above the harbor and builds the Terraces.', { entryId: 'nt-terraces' }),
				el(NT, tl, 'nt-era-present', 'The Low Lantern lights its first lamp', 1194, 'Smugglers organise and give themselves a name.', { entryId: 'nt-lantern', icon: 'flame' }),
				el(NT, tl, 'nt-era-present', 'The Drowned Vault found', 1203, 'Admiralty divers find a sealed vault under the shoals and tell no one.', { entryId: 'nt-vault', visibility: 'gm', icon: 'skull', color: '#5a2a2a' }),
				el(NT, tl, 'nt-era-present', 'Night of the Drowned Bell', 1207, 'Both calendars agree: the bell rings tonight.', { entryId: 'nt-ev-bell', calendarDate: { calendarId: H, year: 1207, month: 8, day: 14 }, icon: 'star', color: '#6a4c9c' })
			].filter((x): x is TimelineElement => !!x)
		);
	}

	if (has('ls-compact')) {
		const tl = 'ls-tl-century';
		n = 0;
		out.entries.push(timeline(tl, LS, 'The Danubian Century', 'From the spring that didn’t end to the Rail Charter: the history every inspector is expected to know.', 'World history', ['ls-compact', 'ls-wire'], 'rail'));
		out.timelineEras.push(
			era('ls-era-spring', LS, tl, 0, 'The Long Spring', 'LS', 1848, 1849, '#5a7a3a', 'star', 'The revolutions that, in this history, were not crushed.'),
			era('ls-era-compact', LS, tl, 1, 'The Compact Years', 'CY', 1849, 1913, '#2b3a55', 'scroll', 'Eleven republics learn to share one river.'),
			era('ls-era-iron', LS, tl, 2, 'Iron Roads', 'IR', 1914, null, '#7a4a2a', 'tower', 'Railways and telegraphs strain a treaty written for barges.')
		);
		out.timelineElements.push(
			...[
				el(LS, tl, 'ls-era-spring', 'Pest refuses to march', 1848, 'The imperial army will not fire on the river cities.', { entryId: 'ls-pest', icon: 'flame' }),
				el(LS, tl, 'ls-era-spring', 'The Compact is signed', 1849, 'Mutual recognition instead of surrender.', { entryId: 'ls-compact', icon: 'scroll', color: '#2b3a55' }),
				el(LS, tl, 'ls-era-compact', 'The Wire Parliament first sits', 1871, 'Disputes go to the wire, not to war.', { entryId: 'ls-wire', icon: 'crown' }),
				el(LS, tl, 'ls-era-compact', 'The Second Hansa founded', 1902, 'The northern ports organise.', { entryId: 'ls-hansa' }),
				el(LS, tl, 'ls-era-iron', 'The Rail Charter tabled', 1921, 'Clause Nine tries to extend river rights to the railways.', { entryId: 'ls-rail', icon: 'tower' }),
				el(LS, tl, 'ls-era-iron', 'Orsova Locks closed “for repairs”', 1923, 'Twice this year, and no inspector has been allowed to see why.', { entryId: 'ls-orsova', dateLabel: 'Spring, 1923' }),
				el(LS, tl, 'ls-era-iron', 'The Ninth Clause forged', 1923, 'Someone rewrote the clause before it was printed.', { entryId: 'ls-forgery', visibility: 'gm', icon: 'skull' })
			].filter((x): x is TimelineElement => !!x)
		);
	}

	// ---------- calendars: moons, seasons, a parent, reminders ----------
	if (has(H)) {
		out.calendarPatches[H] = {
			suffix: 'H.R.',
			seasons: [
				{ name: 'Thaw', month: 1, day: 1, color: '#7aa37a' },
				{ name: 'High tide', month: 4, day: 1, color: '#3f7486' },
				{ name: 'Brine', month: 7, day: 1, color: '#b07a1f' },
				{ name: 'Dark water', month: 10, day: 1, color: '#4a4a6a' }
			],
			moons: [
				{ name: 'The Pale Lamp', cycle: 28, offset: 3, color: '#e8e2c8' },
				{ name: 'Gullmoon', cycle: 41.5, offset: 10, color: '#c8a0a0' }
			]
		};
		const rem = (id: string, calendarId: string, title: string, description: string, start: Reminder['start'], extra: Partial<Reminder> = {}): Reminder | null =>
			extra.entryId && !has(extra.entryId)
				? null
				: { id, campaignId: NT, calendarId, title, description, start, end: null, entryId: null, recurrence: 'yearly', color: null, visibility: 'members', createdAt: at, updatedAt: at, updatedBy: 'u-ines', ...extra };
		out.reminders.push(
			...[
				rem('nt-rem-fair', H, 'Brinefall Lamp Fair', 'Three nights of lanterns on the Quay.', { year: 1196, month: 8, day: 14 }, { end: { year: 1196, month: 8, day: 16 }, entryId: 'nt-quay', color: '#b07a1f' }),
				rem('nt-rem-sabine', H, 'Sabine’s birthday', 'She will pretend she forgot.', { year: 1180, month: 8, day: 20 }, { entryId: 'nt-sabine', color: '#3f7486' }),
				rem('nt-rem-pay', H, 'Marr pays Mags', 'Thirty crowns, under the Rope Market bridge.', { year: 1205, month: 1, day: 13 }, { recurrence: 'monthly', visibility: 'gm', entryId: 'nt-mags', color: '#8a3a2a' }),
				rem('nt-rem-drowning', H, 'Remembrance of Oss', 'The city goes quiet for the drowned.', { year: 1120, month: 12, day: 1 }, { color: '#2b4a66' }),
				has(T) ? rem('nt-rem-vigil', T, 'Vigil of the Bell', 'The monks keep silence from dusk to the first toll.', { year: 77, month: 1, day: 25 }, { entryId: 'nt-bell', color: '#6a4c9c' }) : null
			].filter((x): x is Reminder => !!x)
		);
	}
	if (has(T) && has(H)) out.calendarPatches[T] = { parentId: H, moons: [{ name: 'The Pale Lamp', cycle: 28, offset: 3, color: '#e8e2c8' }] };

	// ---------- properties on a few entries ----------
	let order = 0;
	const prop = (entryId: string, type: PropertyConfig['type'], name: string, value: EntryProperty['value'], extra: Partial<EntryProperty> = {}): EntryProperty | null => {
		const e = existing.find((x) => x.id === entryId && !x.deletedAt);
		if (!e) return null;
		return { ...cfg(type, name), id: `${entryId}-p${++order}`, campaignId: e.campaignId, entryId, value, order, kitId: null, updatedAt: at, updatedBy: 'u-ines', ...extra };
	};
	out.properties.push(
		...[
			prop('nt-sabine', 'section', 'Vitals', null, { kitId: 'nt-kit-pc' }),
			prop('nt-sabine', 'number', 'Level', 4, { min: '1', max: '20', pinned: true, kitId: 'nt-kit-pc' }),
			prop('nt-sabine', 'number', 'Constitution', 13, { min: '1', max: '30', kitId: 'nt-kit-pc' }),
			prop('nt-sabine', 'formula', 'MaxHP', null, { formula: 'ceil(({Constitution} * {Level}) / 2)', description: 'Half of Constitution × Level, rounded up.', kitId: 'nt-kit-pc' }),
			prop('nt-sabine', 'number', 'HP', 19, { min: '0', max: '{MaxHP}', pinned: true, kitId: 'nt-kit-pc' }),
			prop('nt-sabine', 'number', 'Armor', 12, { kitId: 'nt-kit-pc' }),
			prop('nt-sabine', 'section', 'Standing', null),
			prop('nt-sabine', 'dropdown', 'Reputation', 'Trusted', { options: ['Unknown', 'Trusted', 'Notorious'], pinned: true }),
			prop('nt-sabine', 'entry', 'Patron', 'nt-sound'),
			prop('nt-sabine', 'text', 'Admiralty file', 'Marked for watch: knows the shoals too well.', { visibility: 'gm' }),
			prop('nt-mags', 'number', 'Debt to the Admiralty', 340, { visibility: 'gm' }),
			prop('nt-mags', 'formula', 'Months to repay', null, { formula: 'ceil({Debt to the Admiralty} / 30)', visibility: 'gm' }),
			prop('nt-mags', 'formula', 'Owes (shared)', null, { formula: '{Debt to the Admiralty}', description: 'Shared with players to show that a formula never leaks a GM-only value.' }),
			prop('nt-quay', 'number', 'Population', 4200, { pinned: true, kitId: 'nt-kit-settlement' }),
			prop('nt-quay', 'dropdown', 'Climate', 'Salt fog', { options: ['Temperate', 'Salt fog', 'Arid', 'Frozen'], kitId: 'nt-kit-settlement' }),
			prop('nt-quay', 'number', 'Elevation', 3, { kitId: 'nt-kit-settlement' }),
			prop('ls-varga', 'number', 'Influence', 9, { min: '1', max: '10', pinned: true }),
			prop('ls-varga', 'paragraph', 'Allies', 'Owes favours to [[ls-wire|the Wire Parliament]] and distrusts [[ls-hansa]].'),
			prop('gp-company', 'random', 'Wealth', 'Comfortable', { random: 'Poor, Modest, Comfortable, Rich', pinned: true, kitId: 'gp-kit-org' })
		].filter((x): x is EntryProperty => !!x)
	);

	return out;
}
