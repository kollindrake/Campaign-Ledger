// Campaign Ledger's interface icons, all from Lucide (https://lucide.dev).
//
// This is the one place that maps a name to an icon. Every name is a Lucide
// icon id (kebab-case, as on lucide.dev), so a directory icon picked from the
// full Lucide set and an icon used by the app's own buttons go through the
// same lookup. ALIASES keeps the app's older names working: they are still
// stored on existing directories, timeline markers, property icons and map
// markers, so they are mapped rather than rewritten.
//
// Only the icons below are bundled with every page. Any other Lucide icon (a
// directory icon a GM picked from the icon picker) is loaded on demand, see
// ./lucide-all.ts.
import {
	Anchor,
	Archive,
	ArchiveRestore,
	ArrowLeftRight,
	Backpack,
	Bell,
	Book,
	BookOpen,
	Bookmark,
	Calendar,
	CalendarDays,
	Castle,
	Check,
	ChessRook,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ChevronUp,
	CircleHelp,
	Clock,
	Columns3,
	Compass,
	Copy,
	Crosshair,
	Crown,
	Dices,
	DoorClosed,
	Download,
	Ellipsis,
	ExternalLink,
	Eye,
	EyeOff,
	File,
	FilePlus,
	FileText,
	Flag,
	Flame,
	Folder,
	FolderOpen,
	FolderPlus,
	Funnel,
	Gem,
	Globe,
	Grid3x3,
	GripVertical,
	Heart,
	Hexagon,
	History,
	Hourglass,
	House,
	Image,
	Info,
	KeyRound,
	Landmark,
	Layers,
	Library,
	LayoutDashboard,
	LayoutTemplate,
	Link,
	List,
	ListChecks,
	Lock,
	LogIn,
	LogOut,
	Map,
	MapPin,
	Maximize,
	Menu,
	Minus,
	Moon,
	Mountain,
	MountainSnow,
	Network,
	Palette,
	PanelLeft,
	Orbit,
	Pencil,
	PictureInPicture2,
	Plug,
	Plus,
	RefreshCw,
	RotateCcw,
	Ruler,
	Save,
	Scroll,
	Search,
	Settings,
	Shield,
	ShieldCheck,
	Shrink,
	Expand,
	Skull,
	SlidersHorizontal,
	Star,
	Sun,
	Sword,
	Tent,
	Trash2,
	TreePine,
	TriangleAlert,
	Upload,
	User,
	Users,
	UsersRound,
	Waves,
	X,
	Database,
	FileUp,
	FileSpreadsheet,
	Undo2,
	Redo2,
	Replace,
	WandSparkles,
	CircleCheck,
	CircleX,
	GitMerge,
	ArrowRight,
	ArrowLeft,
	PanelRight,
	Minimize,
	Eraser,
	ListFilter,
	SkipForward,
	ArrowDownUp,
	LayoutGrid,
	ListTree,
	ZoomIn,
	ZoomOut,
	type IconNode
} from 'lucide';

/** Lucide's icon data: the SVG children of a 24×24 icon. */
export type { IconNode };

/** The bundled icons, by Lucide id. */
export const ICONS = {
	anchor: Anchor,
	archive: Archive,
	'archive-arrow-up': ArchiveRestore,
	'arrow-left-right': ArrowLeftRight,
	backpack: Backpack,
	bell: Bell,
	book: Book,
	'book-open': BookOpen,
	bookmark: Bookmark,
	calendar: Calendar,
	'calendar-days': CalendarDays,
	castle: Castle,
	check: Check,
	'chess-rook': ChessRook,
	'chevron-down': ChevronDown,
	'chevron-left': ChevronLeft,
	'chevron-right': ChevronRight,
	'chevron-up': ChevronUp,
	'circle-question-mark': CircleHelp,
	clock: Clock,
	'columns-3': Columns3,
	compass: Compass,
	copy: Copy,
	crosshair: Crosshair,
	crown: Crown,
	dices: Dices,
	'door-closed': DoorClosed,
	download: Download,
	ellipsis: Ellipsis,
	expand: Expand,
	'external-link': ExternalLink,
	eye: Eye,
	'eye-off': EyeOff,
	file: File,
	'file-plus': FilePlus,
	'file-text': FileText,
	flag: Flag,
	flame: Flame,
	folder: Folder,
	'folder-open': FolderOpen,
	'folder-plus': FolderPlus,
	funnel: Funnel,
	gem: Gem,
	globe: Globe,
	'grid-3x3': Grid3x3,
	'grip-vertical': GripVertical,
	heart: Heart,
	hexagon: Hexagon,
	'rotate-ccw-clock': History,
	hourglass: Hourglass,
	house: House,
	image: Image,
	info: Info,
	'key-round': KeyRound,
	landmark: Landmark,
	layers: Layers,
	library: Library,
	'layout-dashboard': LayoutDashboard,
	'layout-template': LayoutTemplate,
	link: Link,
	'layout-grid': LayoutGrid,
	list: List,
	'list-tree': ListTree,
	'list-checks': ListChecks,
	lock: Lock,
	'log-in': LogIn,
	'log-out': LogOut,
	map: Map,
	'map-pin': MapPin,
	maximize: Maximize,
	menu: Menu,
	minus: Minus,
	moon: Moon,
	mountain: Mountain,
	'mountain-snow': MountainSnow,
	network: Network,
	palette: Palette,
	'panel-left': PanelLeft,
	orbit: Orbit,
	pencil: Pencil,
	'picture-in-picture-2': PictureInPicture2,
	plug: Plug,
	plus: Plus,
	'refresh-cw': RefreshCw,
	'rotate-ccw': RotateCcw,
	ruler: Ruler,
	save: Save,
	scroll: Scroll,
	search: Search,
	settings: Settings,
	shield: Shield,
	'shield-check': ShieldCheck,
	shrink: Shrink,
	skull: Skull,
	'sliders-horizontal': SlidersHorizontal,
	star: Star,
	sun: Sun,
	sword: Sword,
	tent: Tent,
	trash: Trash2,
	'tree-pine': TreePine,
	'triangle-exclamation-point': TriangleAlert,
	upload: Upload,
	user: User,
	users: Users,
	'users-round': UsersRound,
	'waves-horizontal': Waves,
	database: Database,
	'file-up': FileUp,
	'file-spreadsheet': FileSpreadsheet,
	'undo-2': Undo2,
	'redo-2': Redo2,
	replace: Replace,
	'wand-sparkles': WandSparkles,
	'circle-check': CircleCheck,
	'circle-x': CircleX,
	'git-merge': GitMerge,
	'arrow-right': ArrowRight,
	'arrow-left': ArrowLeft,
	'panel-right': PanelRight,
	minimize: Minimize,
	eraser: Eraser,
	'list-filter': ListFilter,
	'skip-forward': SkipForward,
	'arrow-down-up': ArrowDownUp,
	x: X,
	'zoom-in': ZoomIn,
	'zoom-out': ZoomOut
} satisfies Record<string, IconNode>;

/**
 * Other names and what they draw. Older Campaign Ledger icon names and what they draw now. Kept so stored
 * values (directory, timeline, property and map marker icons) still render.
 * 'pin' was the app's map pin before Lucide's own push-pin 'pin' existed, so it
 * stays a map pin and the icon picker leaves Lucide's 'pin' out.
 */
export const ALIASES = {
	home: 'house',
	columns: 'columns-3',
	'bookmark-fill': 'bookmark',
	logout: 'log-out',
	pin: 'map-pin',
	chevron: 'chevron-right',
	close: 'x',
	sidebar: 'panel-left',
	dice: 'dices',
	swap: 'arrow-left-right',
	external: 'external-link',
	refresh: 'refresh-cw',
	bag: 'backpack',
	alert: 'triangle-exclamation-point',
	web: 'network',
	fit: 'maximize',
	edit: 'pencil',
	grip: 'grip-vertical',
	wave: 'waves-horizontal',
	tower: 'chess-rook',
	kit: 'layers',
	up: 'chevron-up',
	down: 'chevron-down',
	key: 'key-round',
	ruins: 'landmark',
	tree: 'tree-pine',
	cave: 'mountain-snow',
	door: 'door-closed',
	question: 'circle-question-mark',
	grid: 'grid-3x3',
	hex: 'hexagon',
	filter: 'funnel',
	minimap: 'picture-in-picture-2',
	// Lucide's own older names, as used on lucide.dev before its 1.x renames
	'trash-2': 'trash',
	history: 'rotate-ccw-clock',
	waves: 'waves-horizontal',
	'triangle-alert': 'triangle-exclamation-point',
	'circle-help': 'circle-question-mark',
	'archive-restore': 'archive-arrow-up'
} as const satisfies Record<string, string>;

export type BundledIcon = keyof typeof ICONS;
/** A name the app's own code may pass to <Icon>: a bundled Lucide id or an older alias. */
export type IconName = BundledIcon | keyof typeof ALIASES;

/** Standard icon sizes in pixels (see <Icon size>). */
export const ICON_SIZE = { sm: 16, md: 18, nav: 20, lg: 24 } as const;
export type IconSize = keyof typeof ICON_SIZE | number;
export const ICON_STROKE = 1.75;

/** The Lucide id a name draws: aliases resolved, anything else unchanged. */
export function canonicalIcon(name: string | null | undefined): string {
	if (!name) return '';
	return (ALIASES as Record<string, string>)[name] ?? name;
}

/** Lucide's export name for an id: 'grid-3x3' -> 'Grid3x3'. */
export const pascalIcon = (id: string) =>
	id
		.split('-')
		.map((p) => p.charAt(0).toUpperCase() + p.slice(1))
		.join('');

// Icons loaded on demand (the full Lucide set), filled by ./lucide-all.ts.
const extra = new globalThis.Map<string, IconNode>();
let full: Record<string, IconNode> | null = null;

/** Make the whole Lucide set available to iconNode() (server start-up, icon picker). */
export function registerAllIcons(all: Record<string, unknown>) {
	full = all as Record<string, IconNode>;
}
export const hasAllIcons = () => full !== null;

/**
 * Make a few more icons drawable without the full set, by Lucide id. A module
 * whose icons only its own pages need (the map pin icons) registers them here
 * instead of adding them to ICONS, which every page carries.
 */
export function registerIcons(icons: Record<string, IconNode>) {
	for (const [id, node] of Object.entries(icons)) extra.set(id, node);
}

/** The icon data for a name, or null when it is not bundled and the full set has not loaded yet. */
export function iconNode(name: string | null | undefined): IconNode | null {
	const id = canonicalIcon(name);
	if (!id) return null;
	const bundled = (ICONS as Record<string, IconNode>)[id];
	if (bundled) return bundled;
	const cached = extra.get(id);
	if (cached) return cached;
	const found = full?.[pascalIcon(id)];
	if (found) extra.set(id, found);
	return found ?? null;
}

const escAttr = (v: unknown) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const markupCache = new WeakMap<IconNode, string>();

/**
 * An icon's inner SVG as one string, cached per icon. Icon.svelte draws it
 * with {@html}: the same paths, without Svelte's per-element hydration
 * markers, which made an icon two to three times its own size in the page.
 */
export function iconMarkup(node: IconNode): string {
	let out = markupCache.get(node);
	if (out === undefined) {
		out = (node as unknown as [string, Record<string, unknown>][])
			.map(([tag, attrs]) => `<${tag}${Object.entries(attrs ?? {}).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('')}/>`)
			.join('');
		markupCache.set(node, out);
	}
	return out;
}

/** Is this name drawn without loading the full set? */
export const isBundledIcon = (name: string | null | undefined) => canonicalIcon(name) in ICONS;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** An icon as an SVG string, for HTML drawn outside Svelte (Leaflet map markers). */
export function iconSvgString(name: string, size = 16, strokeWidth = ICON_STROKE): string {
	const node = iconNode(name) ?? ICONS['map-pin'];
	const children = node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(String(v))}"`).join(' ')}/>`).join('');
	return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${children}</svg>`;
}
