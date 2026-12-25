// Icons for map markers, legends and the map toolbar. Markers are drawn by
// Leaflet outside Svelte, so they need the SVG as a string: markerIconSvg().
// The icons are Lucide, from #lib/icons/registry; the marker names below are
// the stored values (older names map through its ALIASES). Pin icons that the
// rest of the app doesn't use are registered here, so only pages that import
// this module carry them.
import {
	Anvil,
	Axe,
	BedDouble,
	Beer,
	Bird,
	Bone,
	BowArrow,
	Bridge,
	Building,
	BuildingComplex,
	Caravan,
	Church,
	Coins,
	CookingPot,
	Dam,
	Droplets,
	Factory,
	Fence,
	Fish,
	FlagTriangleRight,
	Footprints,
	Ghost,
	Hammer,
	HandCoins,
	Hospital,
	Key,
	Lighthouse,
	MapPinned,
	Milestone,
	PawPrint,
	Pickaxe,
	Route,
	Sailboat,
	Scale,
	Ship,
	Shrub,
	Signpost,
	Snowflake,
	Sparkles,
	Store,
	Swords,
	TentTree,
	Tombstone,
	TrainTrack,
	TreeDeciduous,
	TreePalm,
	Trees,
	University,
	UtensilsCrossed,
	Warehouse,
	Waypoints,
	Wheat,
	Wine,
	type IconNode
} from 'lucide';
import { iconSvgString, registerIcons } from '#lib/icons/registry';

/** Map pin icons that aren't in the app-wide bundle, by Lucide id. */
export const MAP_ONLY_ICONS = {
	anvil: Anvil,
	axe: Axe,
	'bed-double': BedDouble,
	beer: Beer,
	bird: Bird,
	bone: Bone,
	'bow-arrow': BowArrow,
	bridge: Bridge,
	building: Building,
	'building-complex': BuildingComplex,
	caravan: Caravan,
	church: Church,
	coins: Coins,
	'cooking-pot': CookingPot,
	dam: Dam,
	droplets: Droplets,
	factory: Factory,
	fence: Fence,
	fish: Fish,
	'flag-triangle-right': FlagTriangleRight,
	footprints: Footprints,
	ghost: Ghost,
	hammer: Hammer,
	'hand-coins': HandCoins,
	hospital: Hospital,
	key: Key,
	lighthouse: Lighthouse,
	'map-pinned': MapPinned,
	milestone: Milestone,
	'paw-print': PawPrint,
	pickaxe: Pickaxe,
	route: Route,
	sailboat: Sailboat,
	scale: Scale,
	ship: Ship,
	shrub: Shrub,
	signpost: Signpost,
	snowflake: Snowflake,
	sparkles: Sparkles,
	store: Store,
	swords: Swords,
	'tent-tree': TentTree,
	tombstone: Tombstone,
	'train-track': TrainTrack,
	'tree-deciduous': TreeDeciduous,
	'tree-palm': TreePalm,
	trees: Trees,
	university: University,
	'utensils-crossed': UtensilsCrossed,
	warehouse: Warehouse,
	waypoints: Waypoints,
	wheat: Wheat,
	wine: Wine
} satisfies Record<string, IconNode>;
registerIcons(MAP_ONLY_ICONS);

export type MarkerIconGroup = { label: string; icons: { name: string; label: string }[] };

const group = (label: string, icons: [string, string][]): MarkerIconGroup => ({ label, icons: icons.map(([name, l]) => ({ name, label: l })) });

/**
 * Icons a GM can choose for a marker or marker category, grouped for the
 * picker. Names are stored as they are written here: the original 26 keep
 * their older names (pin, tower, ruins, tree, cave, door, question, wave, bag),
 * newer ones are Lucide ids.
 */
export const MARKER_ICON_GROUPS: MarkerIconGroup[] = [
	group('Settlements & buildings', [
		['pin', 'Map pin'],
		['map-pinned', 'Pinned place'],
		['castle', 'Castle'],
		['tower', 'Tower'],
		['house', 'House'],
		['building-complex', 'Building complex'],
		['building', 'Building'],
		['church', 'Temple or church'],
		['ruins', 'Ruins or landmark'],
		['store', 'Shop'],
		['warehouse', 'Warehouse'],
		['factory', 'Workshop or mill'],
		['library', 'Library'],
		['university', 'Academy'],
		['hospital', 'Healer'],
		['lighthouse', 'Lighthouse'],
		['tombstone', 'Grave or crypt'],
		['door', 'Door or entrance'],
		['fence', 'Wall or palisade'],
		['dam', 'Dam']
	]),
	group('Roads & travel', [
		['bridge', 'Bridge'],
		['tent', 'Camp'],
		['tent-tree', 'Wilderness camp'],
		['signpost', 'Signpost'],
		['milestone', 'Milestone'],
		['route', 'Route'],
		['waypoints', 'Waypoints'],
		['footprints', 'Trail'],
		['train-track', 'Rails'],
		['caravan', 'Caravan'],
		['compass', 'Compass'],
		['flag', 'Flag'],
		['flag-triangle-right', 'Pennant'],
		['anchor', 'Harbour'],
		['ship', 'Ship'],
		['sailboat', 'Sailboat']
	]),
	group('Nature', [
		['mountain', 'Mountain'],
		['cave', 'Peak or cave'],
		['tree', 'Pine'],
		['trees', 'Forest'],
		['tree-deciduous', 'Tree'],
		['tree-palm', 'Palm'],
		['shrub', 'Shrubland'],
		['wheat', 'Farmland'],
		['wave', 'Water'],
		['droplets', 'Spring'],
		['fish', 'Fishery'],
		['snowflake', 'Frozen land'],
		['sun', 'Desert or sun'],
		['moon', 'Moon'],
		['bird', 'Bird'],
		['paw-print', 'Beasts']
	]),
	group('Inns & trade', [
		['beer', 'Tavern'],
		['wine', 'Winery'],
		['utensils-crossed', 'Food'],
		['cooking-pot', 'Kitchen'],
		['bed-double', 'Inn'],
		['coins', 'Treasure or bank'],
		['hand-coins', 'Market'],
		['scale', 'Court or trade'],
		['bag', 'Supplies'],
		['gem', 'Gem'],
		['pickaxe', 'Mine'],
		['hammer', 'Smithy'],
		['anvil', 'Forge'],
		['axe', 'Lumber camp']
	]),
	group('Danger & mystery', [
		['sword', 'Sword'],
		['swords', 'Battle'],
		['bow-arrow', 'Archers'],
		['crosshair', 'Target'],
		['skull', 'Skull'],
		['bone', 'Bones'],
		['ghost', 'Haunting'],
		['shield', 'Shield'],
		['flame', 'Fire'],
		['crown', 'Crown'],
		['scroll', 'Scroll'],
		['key', 'Key'],
		['eye', 'Watcher'],
		['sparkles', 'Magic'],
		['star', 'Star'],
		['question', 'Unknown'],
		['user', 'Person']
	])
];

/** Every icon a marker or category may use, in picker order. */
export const MARKER_ICON_NAMES: readonly string[] = MARKER_ICON_GROUPS.flatMap((g) => g.icons.map((i) => i.name));

const LABELS = new Map(MARKER_ICON_GROUPS.flatMap((g) => g.icons.map((i) => [i.name, i.label] as const)));
/** A marker icon's name for people, e.g. 'building-complex' -> 'Building complex'. */
export const markerIconLabel = (name: string) => LABELS.get(name) ?? name;

const ALLOWED = new Set(MARKER_ICON_NAMES);
export const isMarkerIcon = (v: unknown): v is string => typeof v === 'string' && ALLOWED.has(v);

/** A stroked icon as an SVG string. */
export function iconSvg(name: string, size = 16, strokeWidth = 1.75): string {
	return iconSvgString(name, size, strokeWidth);
}

/** A map pin: a coloured teardrop with the icon inside. Size follows --marker-scale on the map. */
export function markerIconSvg(icon: string, color: string): string {
	const c = /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#2c6623';
	return `<svg class="pin-shape" viewBox="0 0 32 42" aria-hidden="true" focusable="false"><path d="M16 41s13-14.2 13-24.5A13 13 0 0 0 3 16.5C3 26.8 16 41 16 41z" fill="${c}" stroke="#fff" stroke-width="2"/></svg><span class="pin-glyph">${iconSvg(icon, 16, 2.2)}</span>`;
}
