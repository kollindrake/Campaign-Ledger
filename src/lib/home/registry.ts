import { normalizeDoc } from '#lib/richtext';
import type { CardVariant, DocNode, EntryKind, HomeBlock, HomeBlockType } from '#lib/types';

// The homepage block registry. One definition per block type: its label,
// group, default settings and the configuration fields the builder shows.
// The same definitions validate stored and submitted settings on the server
// (normalizeSettings), so the builder can only ever save what a block reads.

export type BlockGroup = 'layout' | 'text' | 'presentation' | 'entries' | 'media' | 'campaign';

export const GROUPS: { id: BlockGroup; label: string }[] = [
	{ id: 'layout', label: 'Layout' },
	{ id: 'presentation', label: 'Banner and header' },
	{ id: 'text', label: 'Text' },
	{ id: 'entries', label: 'Entries' },
	{ id: 'media', label: 'Media' },
	{ id: 'campaign', label: 'Campaign' }
];

export const ALL_KINDS: EntryKind[] = ['character', 'location', 'faction', 'article', 'calendar', 'event', 'session', 'timeline'];
export const CARD_VARIANTS: { value: CardVariant; label: string }[] = [
	{ value: 'standard', label: 'Standard (image above text)' },
	{ value: 'featured', label: 'Featured (large image)' },
	{ value: 'overlay', label: 'Overlay (text on the image)' },
	{ value: 'compact', label: 'Compact (thumbnail and title)' },
	{ value: 'portrait', label: 'Portrait (tall, for characters)' },
	{ value: 'horizontal', label: 'Horizontal (image beside text)' },
	{ value: 'text', label: 'Text only' }
];

/** A target for quick links and banner buttons. Only campaign pages and https links. */
export type LinkTarget =
	| { type: 'entry'; id: string }
	| { type: 'kind'; kind: EntryKind }
	| { type: 'category'; id: string }
	| { type: 'page'; page: 'directory' | 'relations' | 'bookmarks' | 'search' | 'random' }
	| { type: 'url'; url: string };
export interface LinkItem {
	label: string;
	target: LinkTarget;
	style: 'primary' | 'secondary';
}
export interface PrimerItem {
	entryId: string;
	label: string;
}
export interface MapMarker {
	id: string;
	x: number; // 0..100 %
	y: number; // 0..100 %
	label: string;
	entryId: string | null;
	visibility: 'members' | 'gm';
}
export interface GalleryImage {
	file: string;
	alt: string;
	caption: string;
}

type When = (s: Record<string, unknown>) => boolean;
interface Base {
	key: string;
	label: string;
	hint?: string;
	when?: When;
}
export type FieldDef = Base &
	(
		| { kind: 'text'; default: string; max?: number; placeholder?: string }
		| { kind: 'textarea'; default: string; max?: number; placeholder?: string }
		| { kind: 'rich'; default: string } // shorthand source of the default document
		| { kind: 'number'; default: number; min: number; max: number; step?: number }
		| { kind: 'select'; default: string; options: { value: string; label: string }[] }
		| { kind: 'toggle'; default: boolean }
		| { kind: 'entry'; default: string; kinds?: EntryKind[] }
		| { kind: 'entries'; default: string[]; kinds?: EntryKind[]; max?: number }
		| { kind: 'kinds'; default: EntryKind[] }
		| { kind: 'tags'; default: string[] }
		| { kind: 'image'; default: string }
		| { kind: 'images'; default: GalleryImage[] }
		| { kind: 'links'; default: LinkItem[] }
		| { kind: 'primer'; default: PrimerItem[] }
		| { kind: 'markers'; default: MapMarker[] }
		| { kind: 'calendar'; default: string }
		| { kind: 'category'; default: string }
		| { kind: 'url'; default: string; accept: 'audio' | 'video' }
	);

export interface BlockDef {
	type: HomeBlockType;
	label: string;
	group: BlockGroup;
	icon: string;
	description: string;
	title: string;
	showTitle: boolean;
	fields: FieldDef[];
}

const opt = (...pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }));
const variants = (...only: CardVariant[]) => CARD_VARIANTS.filter((v) => !only.length || only.includes(v.value));

// Fields shared by collection blocks (gallery, list): where the entries come from.
const sourceFields = (defaultSource = 'kind', kinds: EntryKind[] = ['article']): FieldDef[] => [
	{
		key: 'source',
		label: 'Entries',
		kind: 'select',
		default: defaultSource,
		options: opt(['manual', 'Hand-picked'], ['kind', 'Every entry of some kinds'], ['tag', 'Entries with some tags'], ['category', 'A directory category'], ['all', 'All entries'])
	},
	{ key: 'entryIds', label: 'Pick entries', kind: 'entries', default: [], when: (s) => s.source === 'manual' },
	{ key: 'kinds', label: 'Kinds', kind: 'kinds', default: kinds, when: (s) => s.source === 'kind' },
	{ key: 'tags', label: 'Tags', kind: 'tags', default: [], when: (s) => s.source === 'tag' },
	{ key: 'categoryId', label: 'Category', kind: 'category', default: '', when: (s) => s.source === 'category' },
	{
		key: 'sort',
		label: 'Order',
		kind: 'select',
		default: 'name',
		options: opt(['name', 'A to Z'], ['updated', 'Recently updated first'], ['created', 'Newest first']),
		when: (s) => s.source !== 'manual'
	}
];

const RICH_HINT = 'Shorthand: ## heading, - list, > quote, --- divider, | table |, :::callout lore Title … :::, [[entry-id]] links an entry.';

export const BLOCKS: BlockDef[] = [
	// ---------- banner and header ----------
	{
		type: 'banner',
		label: 'Campaign banner',
		group: 'presentation',
		icon: 'image',
		description: 'Panoramic artwork with the campaign title, logo and buttons. Image, crop, height and overlay are set in Theme → Banner.',
		title: 'Banner',
		showTitle: false,
		fields: [
			{ key: 'width', label: 'Width', kind: 'select', default: 'full', options: opt(['full', 'Entire page width'], ['container', 'Inside the content column']) },
			{ key: 'subtitle', label: 'Subtitle', kind: 'text', default: '', max: 160, placeholder: 'Leave empty to use the campaign tagline' },
			{ key: 'author', label: 'Author or creator', kind: 'text', default: '', max: 80, placeholder: 'e.g. A campaign by Inés Calder' },
			{ key: 'showDate', label: 'Show the current in-world date', kind: 'toggle', default: true },
			{ key: 'calendarId', label: 'Calendar for the date', kind: 'calendar', default: '', when: (s) => s.showDate === true },
			{ key: 'intro', label: 'Introductory text', kind: 'textarea', default: '', max: 400 },
			{ key: 'showLogo', label: 'Show the campaign logo', kind: 'toggle', default: true },
			{ key: 'titleSize', label: 'Title size', kind: 'select', default: 'large', options: opt(['medium', 'Medium'], ['large', 'Large'], ['huge', 'Huge']) },
			{ key: 'buttons', label: 'Buttons', kind: 'links', default: [], hint: 'Up to four buttons linking to entries or campaign pages.' }
		]
	},
	{
		type: 'campaignHeader',
		label: 'Campaign header',
		group: 'presentation',
		icon: 'flag',
		description: 'Campaign name, subtitle, author and today’s date, without artwork.',
		title: 'Campaign header',
		showTitle: false,
		fields: [
			{ key: 'subtitle', label: 'Subtitle', kind: 'text', default: '', max: 160, placeholder: 'Leave empty to use the campaign tagline' },
			{ key: 'author', label: 'Author or creator', kind: 'text', default: '', max: 80 },
			{ key: 'showDate', label: 'Show the current in-world date', kind: 'toggle', default: true },
			{ key: 'calendarId', label: 'Calendar for the date', kind: 'calendar', default: '', when: (s) => s.showDate === true },
			{ key: 'showLogo', label: 'Show the campaign logo', kind: 'toggle', default: false },
			{ key: 'align', label: 'Alignment', kind: 'select', default: 'center', options: opt(['left', 'Left'], ['center', 'Centred']) }
		]
	},
	// ---------- text ----------
	{
		type: 'introduction',
		label: 'Introduction',
		group: 'text',
		icon: 'book',
		description: 'A rich-text welcome to the setting, with an optional drop cap.',
		title: 'Welcome',
		showTitle: true,
		fields: [
			{ key: 'useCampaignIntro', label: 'Use the campaign introduction from Dashboard settings', kind: 'toggle', default: true },
			{ key: 'doc', label: 'Text', kind: 'rich', default: '', hint: RICH_HINT, when: (s) => s.useCampaignIntro !== true },
			{ key: 'dropCap', label: 'Drop cap on the first letter', kind: 'toggle', default: true },
			{ key: 'lead', label: 'Larger lead text', kind: 'toggle', default: true }
		]
	},
	{
		type: 'richText',
		label: 'Rich text',
		group: 'text',
		icon: 'file',
		description: 'Headings, lists, tables, callouts, spoilers, images and entry links.',
		title: 'Notes',
		showTitle: true,
		fields: [
			{ key: 'doc', label: 'Text', kind: 'rich', default: 'Write something here. Link an entry with [[entry-id]].', hint: RICH_HINT },
			{ key: 'measure', label: 'Line length', kind: 'select', default: 'reading', options: opt(['reading', 'Comfortable reading width'], ['full', 'Fill the column']) }
		]
	},
	{
		type: 'heading',
		label: 'Heading',
		group: 'text',
		icon: 'list',
		description: 'A section heading to break the page into parts.',
		title: 'Heading',
		showTitle: false,
		fields: [
			{ key: 'text', label: 'Heading', kind: 'text', default: 'Chapter title', max: 120 },
			{ key: 'subtitle', label: 'Subtitle', kind: 'text', default: '', max: 200 },
			{ key: 'level', label: 'Level', kind: 'select', default: '2', options: opt(['2', 'Section'], ['3', 'Subsection']) },
			{ key: 'align', label: 'Alignment', kind: 'select', default: 'left', options: opt(['left', 'Left'], ['center', 'Centred']) },
			{ key: 'ornament', label: 'Ornament', kind: 'select', default: 'rule', options: opt(['none', 'None'], ['rule', 'Rule below'], ['flourish', 'Flourishes either side']) }
		]
	},
	{
		type: 'quote',
		label: 'Quote',
		group: 'text',
		icon: 'scroll',
		description: 'An in-world quotation or epigraph.',
		title: 'Quote',
		showTitle: false,
		fields: [
			{ key: 'text', label: 'Quotation', kind: 'textarea', default: 'Every river remembers who built the locks.', max: 800 },
			{ key: 'cite', label: 'Attribution', kind: 'text', default: '', max: 160 },
			{ key: 'style', label: 'Style', kind: 'select', default: 'large', options: opt(['plain', 'Plain'], ['large', 'Large epigraph'], ['framed', 'Framed']) }
		]
	},
	{
		type: 'callout',
		label: 'Callout',
		group: 'text',
		icon: 'alert',
		description: 'A highlighted box for rules, warnings or lore notes.',
		title: 'Callout',
		showTitle: false,
		fields: [
			{ key: 'tone', label: 'Tone', kind: 'select', default: 'note', options: opt(['note', 'Note'], ['lore', 'Lore'], ['warning', 'Warning'], ['danger', 'Danger'], ['success', 'Success']) },
			{ key: 'heading', label: 'Heading', kind: 'text', default: 'Table rule', max: 120 },
			{ key: 'doc', label: 'Text', kind: 'rich', default: 'Write the callout here.', hint: RICH_HINT }
		]
	},
	{
		type: 'columns',
		label: 'Columns',
		group: 'layout',
		icon: 'columns',
		description: 'Two to four columns inside this column, each with its own blocks. Use it to nest layouts.',
		title: 'Columns',
		showTitle: false,
		fields: [{ key: 'gap', label: 'Gap between columns', kind: 'select', default: 'medium', options: opt(['none', 'None'], ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']) }]
	},
	{
		type: 'divider',
		label: 'Divider',
		group: 'text',
		icon: 'list',
		description: 'A line, ornament or space between sections.',
		title: 'Divider',
		showTitle: false,
		fields: [{ key: 'style', label: 'Style', kind: 'select', default: 'ornament', options: opt(['line', 'Line'], ['double', 'Double line'], ['ornament', 'Ornament'], ['space', 'Empty space']) }]
	},
	{
		type: 'spoiler',
		label: 'Spoiler',
		group: 'text',
		icon: 'eye-off',
		description: 'Text hidden until the reader chooses to reveal it.',
		title: 'Spoiler',
		showTitle: false,
		fields: [
			{ key: 'label', label: 'Button label', kind: 'text', default: 'Spoiler for session 3', max: 120 },
			{ key: 'doc', label: 'Hidden text', kind: 'rich', default: 'The hidden part.', hint: RICH_HINT }
		]
	},
	{
		type: 'collapsible',
		label: 'Collapsible section',
		group: 'text',
		icon: 'chevron',
		description: 'A titled section readers expand when they want the detail.',
		title: 'More detail',
		showTitle: false,
		fields: [
			{ key: 'summary', label: 'Summary line', kind: 'text', default: 'House rules', max: 160 },
			{ key: 'doc', label: 'Text', kind: 'rich', default: '- First rule\n- Second rule', hint: RICH_HINT },
			{ key: 'open', label: 'Open at first', kind: 'toggle', default: false }
		]
	},
	// ---------- entries ----------
	{
		type: 'worldPrimer',
		label: 'World primer',
		group: 'entries',
		icon: 'book',
		description: 'Recommended reading for newcomers: one lead article and a grid of supporting entries.',
		title: 'World primer',
		showTitle: true,
		fields: [
			{ key: 'intro', label: 'Introduction', kind: 'textarea', default: 'New to the campaign? Read these first.', max: 400 },
			{ key: 'leadId', label: 'Lead article', kind: 'entry', default: '' },
			{ key: 'items', label: 'Supporting entries', kind: 'primer', default: [], hint: 'Label each one (e.g. "Major factions", "Magic system").' },
			{ key: 'gridVariant', label: 'Card style', kind: 'select', default: 'standard', options: variants('standard', 'overlay', 'horizontal', 'compact', 'text') },
			{ key: 'columns', label: 'Columns', kind: 'number', default: 3, min: 1, max: 4 }
		]
	},
	{
		type: 'featuredEntry',
		label: 'Featured entry',
		group: 'entries',
		icon: 'bookmark',
		description: 'One important entry, shown large.',
		title: 'Featured',
		showTitle: true,
		fields: [
			{ key: 'entryId', label: 'Entry', kind: 'entry', default: '' },
			{ key: 'variant', label: 'Card style', kind: 'select', default: 'featured', options: variants('featured', 'overlay', 'horizontal', 'standard') },
			{ key: 'subtitle', label: 'Custom subtitle', kind: 'text', default: '', max: 120 },
			{ key: 'excerpt', label: 'Show an excerpt of the entry', kind: 'toggle', default: true }
		]
	},
	{
		type: 'entryGallery',
		label: 'Entry gallery',
		group: 'entries',
		icon: 'image',
		description: 'A grid of entry cards.',
		title: 'Explore',
		showTitle: true,
		fields: [
			...sourceFields('kind', ['location', 'faction']),
			{ key: 'variant', label: 'Card style', kind: 'select', default: 'standard', options: variants() },
			{ key: 'columns', label: 'Columns', kind: 'number', default: 3, min: 1, max: 5 },
			{ key: 'limit', label: 'Cards per page', kind: 'number', default: 6, min: 1, max: 48 }
		]
	},
	{
		type: 'entryList',
		label: 'Entry list',
		group: 'entries',
		icon: 'list',
		description: 'A compact list of entries.',
		title: 'Entries',
		showTitle: true,
		fields: [
			...sourceFields('kind', ['article']),
			{ key: 'variant', label: 'Style', kind: 'select', default: 'compact', options: variants('compact', 'text', 'horizontal') },
			{ key: 'limit', label: 'Entries per page', kind: 'number', default: 8, min: 1, max: 50 }
		]
	},
	{
		type: 'characterPortraits',
		label: 'Character portraits',
		group: 'entries',
		icon: 'user',
		description: 'Portrait cards for the cast.',
		title: 'Characters',
		showTitle: true,
		fields: [
			{ key: 'source', label: 'Characters', kind: 'select', default: 'role', options: opt(['role', 'By role'], ['manual', 'Hand-picked']) },
			{ key: 'role', label: 'Role', kind: 'select', default: 'all', options: opt(['all', 'Everyone'], ['pc', 'Player characters'], ['npc', 'Non-player characters'], ['ally', 'Allies']), when: (s) => s.source === 'role' },
			{ key: 'entryIds', label: 'Pick characters', kind: 'entries', default: [], kinds: ['character'], when: (s) => s.source === 'manual' },
			{ key: 'variant', label: 'Card style', kind: 'select', default: 'portrait', options: variants('portrait', 'overlay', 'compact', 'standard') },
			{ key: 'showPlayer', label: 'Show who plays each character', kind: 'toggle', default: true },
			{ key: 'limit', label: 'Portraits per page', kind: 'number', default: 8, min: 1, max: 48 }
		]
	},
	{
		type: 'entryDirectory',
		label: 'Entry directory',
		group: 'entries',
		icon: 'list',
		description: 'Every visible entry, grouped by kind, A to Z.',
		title: 'Directory',
		showTitle: true,
		fields: [
			{ key: 'kinds', label: 'Kinds', kind: 'kinds', default: ['character', 'location', 'faction', 'article'] },
			{ key: 'perGroup', label: 'Entries per kind before "Show more"', kind: 'number', default: 8, min: 3, max: 50 }
		]
	},
	{
		type: 'worldDirectory',
		label: 'World directory',
		group: 'entries',
		icon: 'globe',
		description: 'The hierarchical world encyclopedia (set up in Appearance → World directory).',
		title: 'World encyclopedia',
		showTitle: true,
		fields: [
			{ key: 'rootId', label: 'Start from', kind: 'category', default: '', hint: 'Empty shows every top-level category.' },
			{ key: 'style', label: 'Style', kind: 'select', default: 'tiles', options: opt(['tiles', 'Category tiles'], ['tree', 'Expandable tree']) },
			{ key: 'showCounts', label: 'Show entry counts', kind: 'toggle', default: true },
			{ key: 'showDescriptions', label: 'Show descriptions', kind: 'toggle', default: true }
		]
	},
	{
		type: 'recentUpdated',
		label: 'Recently updated',
		group: 'entries',
		icon: 'refresh',
		description: 'Entries edited most recently.',
		title: 'Recently updated',
		showTitle: true,
		fields: [
			{ key: 'kinds', label: 'Kinds', kind: 'kinds', default: ['character', 'location', 'faction', 'article', 'session'] },
			{ key: 'variant', label: 'Style', kind: 'select', default: 'compact', options: variants() },
			{ key: 'limit', label: 'How many', kind: 'number', default: 6, min: 1, max: 30 },
			{ key: 'columns', label: 'Columns', kind: 'number', default: 4, min: 1, max: 5, when: (s) => s.variant !== 'compact' && s.variant !== 'text' }
		]
	},
	{
		type: 'recentCreated',
		label: 'Recently created',
		group: 'entries',
		icon: 'plus',
		description: 'The newest entries.',
		title: 'New in the world',
		showTitle: true,
		fields: [
			{ key: 'kinds', label: 'Kinds', kind: 'kinds', default: ['character', 'location', 'faction', 'article'] },
			{ key: 'variant', label: 'Style', kind: 'select', default: 'standard', options: variants() },
			{ key: 'limit', label: 'How many', kind: 'number', default: 4, min: 1, max: 30 },
			{ key: 'columns', label: 'Columns', kind: 'number', default: 4, min: 1, max: 5, when: (s) => s.variant !== 'compact' && s.variant !== 'text' }
		]
	},
	{
		type: 'randomEntry',
		label: 'Random entry',
		group: 'entries',
		icon: 'dice',
		description: 'A button that opens a random visible entry.',
		title: 'Wander the world',
		showTitle: true,
		fields: [
			{ key: 'kinds', label: 'Only these kinds', kind: 'kinds', default: [], hint: 'Empty allows every kind.' },
			{ key: 'tags', label: 'Only entries with these tags', kind: 'tags', default: [] },
			{ key: 'buttonLabel', label: 'Button label', kind: 'text', default: 'Open a random entry', max: 60 },
			{ key: 'preview', label: 'Show one random entry as a card', kind: 'toggle', default: true }
		]
	},
	{
		type: 'relatedEntries',
		label: 'Related entries',
		group: 'entries',
		icon: 'web',
		description: 'What links to and from one entry, plus its relations.',
		title: 'Related',
		showTitle: true,
		fields: [
			{ key: 'entryId', label: 'Entry', kind: 'entry', default: '' },
			{ key: 'variant', label: 'Style', kind: 'select', default: 'compact', options: variants('compact', 'text', 'horizontal', 'standard') },
			{ key: 'limit', label: 'How many', kind: 'number', default: 6, min: 1, max: 24 }
		]
	},
	// ---------- media ----------
	{
		type: 'image',
		label: 'Image',
		group: 'media',
		icon: 'image',
		description: 'One uploaded image with a caption.',
		title: 'Image',
		showTitle: false,
		fields: [
			{ key: 'file', label: 'Image', kind: 'image', default: '' },
			{ key: 'alt', label: 'Description for screen readers', kind: 'text', default: '', max: 300 },
			{ key: 'caption', label: 'Caption', kind: 'text', default: '', max: 300 },
			{ key: 'height', label: 'Height (px, 0 = natural)', kind: 'number', default: 0, min: 0, max: 900, step: 10 },
			{ key: 'focusX', label: 'Focal point across (%)', kind: 'number', default: 50, min: 0, max: 100, when: (s) => Number(s.height) > 0 },
			{ key: 'focusY', label: 'Focal point down (%)', kind: 'number', default: 50, min: 0, max: 100, when: (s) => Number(s.height) > 0 },
			{ key: 'linkId', label: 'Link to entry', kind: 'entry', default: '' }
		]
	},
	{
		type: 'imageGallery',
		label: 'Image gallery',
		group: 'media',
		icon: 'image',
		description: 'Several uploaded images; click one to enlarge it.',
		title: 'Gallery',
		showTitle: true,
		fields: [
			{ key: 'images', label: 'Images', kind: 'images', default: [] },
			{ key: 'columns', label: 'Columns', kind: 'number', default: 3, min: 1, max: 6 },
			{ key: 'shape', label: 'Thumbnails', kind: 'select', default: 'square', options: opt(['square', 'Square'], ['wide', 'Wide'], ['natural', 'Natural shape']) }
		]
	},
	{
		type: 'map',
		label: 'Map',
		group: 'media',
		icon: 'pin',
		description: 'An uploaded map image with markers linking to entries.',
		title: 'Map',
		showTitle: true,
		fields: [
			{ key: 'file', label: 'Map image', kind: 'image', default: '' },
			{ key: 'alt', label: 'Description for screen readers', kind: 'text', default: '', max: 300 },
			{ key: 'mode', label: 'Display', kind: 'select', default: 'interactive', options: opt(['interactive', 'Interactive (markers and zoom)'], ['static', 'Static image']) },
			{ key: 'markers', label: 'Markers', kind: 'markers', default: [], when: (s) => s.mode !== 'static' },
			{ key: 'height', label: 'Preview height (px)', kind: 'number', default: 420, min: 200, max: 900, step: 10 },
			{ key: 'linkId', label: '"Open full map" links to', kind: 'entry', default: '', hint: 'Usually a location or article. Empty opens the map image full screen.' }
		]
	},
	{
		type: 'audio',
		label: 'Audio player',
		group: 'media',
		icon: 'clock',
		description: 'Ambient music or a recorded reading, from an https link.',
		title: 'Listen',
		showTitle: true,
		fields: [
			{ key: 'url', label: 'Audio file link (https, .mp3 .ogg .wav .m4a)', kind: 'url', default: '', accept: 'audio' },
			{ key: 'description', label: 'Description', kind: 'text', default: '', max: 200 },
			{ key: 'loop', label: 'Loop', kind: 'toggle', default: false }
		]
	},
	{
		type: 'video',
		label: 'Embedded video',
		group: 'media',
		icon: 'external',
		description: 'A YouTube or Vimeo video, loaded only when the reader presses play.',
		title: 'Watch',
		showTitle: true,
		fields: [
			{ key: 'url', label: 'YouTube or Vimeo link', kind: 'url', default: '', accept: 'video' },
			{ key: 'caption', label: 'Caption', kind: 'text', default: '', max: 200 },
			{ key: 'aspect', label: 'Shape', kind: 'select', default: '16/9', options: opt(['16/9', 'Widescreen'], ['4/3', 'Classic'], ['21/9', 'Cinematic']) }
		]
	},
	{
		type: 'logo',
		label: 'Campaign logo',
		group: 'media',
		icon: 'flag',
		description: 'The logo uploaded in Theme → Banner.',
		title: 'Logo',
		showTitle: false,
		fields: [
			{ key: 'size', label: 'Size', kind: 'select', default: 'medium', options: opt(['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']) },
			{ key: 'align', label: 'Alignment', kind: 'select', default: 'center', options: opt(['left', 'Left'], ['center', 'Centred'], ['right', 'Right']) },
			{ key: 'caption', label: 'Caption', kind: 'text', default: '', max: 120 }
		]
	},
	// ---------- campaign ----------
	{
		type: 'calendar',
		label: 'Calendar',
		group: 'campaign',
		icon: 'calendar',
		description: 'Today’s in-world date, a month you can page through, and what is coming up.',
		title: 'Calendar',
		showTitle: true,
		fields: [
			{ key: 'calendarId', label: 'Calendar', kind: 'calendar', default: '' },
			{ key: 'showMonth', label: 'Show the month grid', kind: 'toggle', default: true },
			{ key: 'upcoming', label: 'Upcoming events to list', kind: 'number', default: 4, min: 0, max: 12 }
		]
	},
	{
		type: 'timeline',
		label: 'Timeline',
		group: 'campaign',
		icon: 'hourglass',
		description: 'Events in order: dated events from a calendar, or one of your timeline entries with its eras.',
		title: 'Timeline',
		showTitle: true,
		fields: [
			{ key: 'source', label: 'Show', kind: 'select', default: 'events', options: opt(['events', 'Dated events from a calendar'], ['timeline', 'A timeline entry']) },
			{ key: 'timelineId', label: 'Timeline', kind: 'entry', default: '', kinds: ['timeline'], when: (s) => s.source === 'timeline' },
			{ key: 'calendarId', label: 'Calendar for the dates', kind: 'calendar', default: '', when: (s) => s.source !== 'timeline' },
			{ key: 'era', label: 'Era name shown above the timeline', kind: 'text', default: '', max: 80, when: (s) => s.source !== 'timeline' },
			{ key: 'tags', label: 'Only events with these tags', kind: 'tags', default: [], when: (s) => s.source !== 'timeline' },
			{ key: 'range', label: 'Events', kind: 'select', default: 'all', options: opt(['all', 'All'], ['past', 'Already happened'], ['future', 'Still to come']), when: (s) => s.source !== 'timeline' },
			{ key: 'orientation', label: 'Layout', kind: 'select', default: 'vertical', options: opt(['vertical', 'Vertical'], ['horizontal', 'Horizontal strip']) },
			{ key: 'limit', label: 'How many', kind: 'number', default: 8, min: 2, max: 40 }
		]
	},
	{
		type: 'upcomingEvents',
		label: 'Upcoming events',
		group: 'campaign',
		icon: 'clock',
		description: 'The next events across every calendar.',
		title: 'Coming up',
		showTitle: true,
		fields: [
			{ key: 'calendarId', label: 'Dates from calendar', kind: 'calendar', default: '' },
			{ key: 'limit', label: 'How many', kind: 'number', default: 5, min: 1, max: 20 }
		]
	},
	{
		type: 'recentSessions',
		label: 'Recent sessions',
		group: 'campaign',
		icon: 'book',
		description: 'The latest session logs.',
		title: 'Recent sessions',
		showTitle: true,
		fields: [
			{ key: 'limit', label: 'How many', kind: 'number', default: 3, min: 1, max: 12 },
			{ key: 'showSummary', label: 'Show summaries', kind: 'toggle', default: true }
		]
	},
	{
		type: 'previouslyOn',
		label: 'Previously on',
		group: 'campaign',
		icon: 'book',
		description: 'The last session played and the thread it left open.',
		title: 'Previously on',
		showTitle: true,
		fields: []
	},
	{
		type: 'statistics',
		label: 'Campaign statistics',
		group: 'campaign',
		icon: 'list',
		description: 'Counts of the content each reader can see.',
		title: 'The world so far',
		showTitle: true,
		fields: [
			{ key: 'kinds', label: 'Count these kinds', kind: 'kinds', default: ['character', 'location', 'faction', 'article', 'event', 'session', 'calendar'] },
			{ key: 'relations', label: 'Count relations', kind: 'toggle', default: true },
			{ key: 'style', label: 'Style', kind: 'select', default: 'tiles', options: opt(['tiles', 'Tiles'], ['inline', 'One line']) }
		]
	},
	{
		type: 'quickLinks',
		label: 'Quick links',
		group: 'campaign',
		icon: 'link',
		description: 'Shortcuts to entries and campaign pages.',
		title: 'Quick links',
		showTitle: true,
		fields: [
			{ key: 'links', label: 'Links', kind: 'links', default: [] },
			{ key: 'style', label: 'Style', kind: 'select', default: 'tiles', options: opt(['tiles', 'Tiles'], ['buttons', 'Buttons'], ['list', 'List']) }
		]
	},
	{
		type: 'tableOfContents',
		label: 'Table of contents',
		group: 'campaign',
		icon: 'list',
		description: 'Links to every titled block on this homepage.',
		title: 'On this page',
		showTitle: true,
		fields: [{ key: 'style', label: 'Style', kind: 'select', default: 'list', options: opt(['list', 'List'], ['inline', 'One line']) }]
	}
];

export const BLOCK_MAP = Object.fromEntries(BLOCKS.map((b) => [b.type, b])) as Record<HomeBlockType, BlockDef>;

// ---------- validation ----------

const IMAGE_NAME = /^[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/;
const ID = /^[a-z0-9-]{1,80}$/;
const s = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const n = (v: unknown, min: number, max: number, fb: number) => {
	const x = typeof v === 'number' ? v : Number(v);
	return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : fb;
};
const id = (v: unknown) => (typeof v === 'string' && ID.test(v) ? v : '');

export function safeUrl(v: unknown, accept: 'audio' | 'video'): string {
	if (typeof v !== 'string') return '';
	let u: URL;
	try {
		u = new URL(v.trim());
	} catch {
		return '';
	}
	if (u.protocol !== 'https:' || u.username || u.password) return '';
	if (accept === 'video') return videoEmbed(u.toString()) ? u.toString().slice(0, 500) : '';
	return /\.(mp3|ogg|oga|wav|m4a|aac|flac|opus)$/i.test(u.pathname) ? u.toString().slice(0, 500) : '';
}

/** The privacy-friendly embed address for a YouTube or Vimeo link, or null. */
export function videoEmbed(url: string): { provider: 'youtube' | 'vimeo'; embed: string; id: string } | null {
	let u: URL;
	try {
		u = new URL(url);
	} catch {
		return null;
	}
	if (u.protocol !== 'https:') return null;
	const host = u.hostname.replace(/^www\.|^m\./, '');
	let yt: string | null = null;
	if (host === 'youtu.be') yt = u.pathname.slice(1);
	else if (host === 'youtube.com' || host === 'youtube-nocookie.com') yt = u.searchParams.get('v') ?? (/^\/(embed|shorts|live)\/([^/]+)/.exec(u.pathname)?.[2] ?? null);
	if (yt && /^[\w-]{6,20}$/.test(yt)) return { provider: 'youtube', id: yt, embed: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0` };
	if (host === 'vimeo.com' || host === 'player.vimeo.com') {
		const vm = /(\d{5,12})/.exec(u.pathname)?.[1];
		if (vm) return { provider: 'vimeo', id: vm, embed: `https://player.vimeo.com/video/${vm}?autoplay=1&dnt=1` };
	}
	return null;
}

function link(v: unknown): LinkItem | null {
	const l = v as { label?: unknown; target?: Record<string, unknown>; style?: unknown } | null;
	const t = l?.target;
	if (!t) return null;
	let target: LinkTarget | null = null;
	if (t.type === 'entry' && id(t.id)) target = { type: 'entry', id: id(t.id) };
	else if (t.type === 'kind' && ALL_KINDS.includes(t.kind as EntryKind)) target = { type: 'kind', kind: t.kind as EntryKind };
	else if (t.type === 'category' && id(t.id)) target = { type: 'category', id: id(t.id) };
	else if (t.type === 'page' && ['directory', 'relations', 'bookmarks', 'search', 'random'].includes(t.page as string)) target = { type: 'page', page: t.page as 'directory' };
	else if (t.type === 'url') {
		try {
			const u = new URL(String(t.url));
			if (u.protocol === 'https:' && !u.username && !u.password) target = { type: 'url', url: u.toString().slice(0, 500) };
		} catch {
			/* dropped */
		}
	}
	if (!target) return null;
	return { label: s(l!.label, 60), target, style: l!.style === 'secondary' ? 'secondary' : 'primary' };
}

function fieldValue(f: FieldDef, v: unknown): unknown {
	switch (f.kind) {
		case 'text':
		case 'textarea':
			return typeof v === 'string' ? v.slice(0, f.max ?? 2000) : f.default;
		case 'rich': {
			const d = normalizeDoc(v);
			return d.content.length || (v as DocNode)?.type === 'doc' ? d : null; // null = default document
		}
		case 'number':
			return Math.round(n(v, f.min, f.max, f.default) / (f.step ?? 1)) * (f.step ?? 1);
		case 'select':
			return f.options.some((o) => o.value === v) ? v : f.default;
		case 'toggle':
			return typeof v === 'boolean' ? v : f.default;
		case 'entry':
		case 'calendar':
		case 'category':
			return v === undefined ? f.default : id(v);
		case 'entries':
			return Array.isArray(v) ? [...new Set(v.map(id).filter(Boolean))].slice(0, f.max ?? 60) : f.default;
		case 'kinds':
			return Array.isArray(v) ? [...new Set(v.filter((k) => ALL_KINDS.includes(k)))] : f.default;
		case 'tags':
			return Array.isArray(v) ? [...new Set(v.map((t) => s(t, 40).trim().toLocaleLowerCase()).filter(Boolean))].slice(0, 20) : f.default;
		case 'image':
			return typeof v === 'string' && IMAGE_NAME.test(v) ? v : '';
		case 'images':
			return Array.isArray(v)
				? v
						.filter((i) => typeof i?.file === 'string' && IMAGE_NAME.test(i.file))
						.slice(0, 40)
						.map((i) => ({ file: i.file, alt: s(i.alt, 300), caption: s(i.caption, 300) }))
				: f.default;
		case 'links':
			return Array.isArray(v) ? v.map(link).filter(Boolean).slice(0, 24) : f.default;
		case 'primer':
			return Array.isArray(v)
				? v
						.filter((i) => id(i?.entryId))
						.slice(0, 24)
						.map((i) => ({ entryId: id(i.entryId), label: s(i.label, 60) }))
				: f.default;
		case 'markers':
			return Array.isArray(v)
				? v
						.filter((m) => m && typeof m === 'object')
						.slice(0, 80)
						.map((m, i) => ({
							id: id(m.id) || `m${i + 1}`,
							x: n(m.x, 0, 100, 50),
							y: n(m.y, 0, 100, 50),
							label: s(m.label, 80),
							entryId: id(m.entryId) || null,
							visibility: m.visibility === 'gm' ? 'gm' : 'members'
						}))
				: f.default;
		case 'url':
			return safeUrl(v, f.accept);
	}
}

/** Validate a block's settings against its definition. Unknown keys are dropped. */
export function normalizeSettings(type: HomeBlockType, raw: unknown): Record<string, unknown> {
	const def = BLOCK_MAP[type];
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const out: Record<string, unknown> = {};
	for (const f of def.fields) out[f.key] = f.key in r ? fieldValue(f, r[f.key]) : defaultValue(f);
	return out;
}

function defaultValue(f: FieldDef): unknown {
	if (f.kind === 'rich') return null;
	return structuredClone(f.default);
}

/** The document a rich field holds, or the field's default text. */
export function richValue(block: HomeBlock, key: string): DocNode | null {
	const v = block.settings[key] as DocNode | null | undefined;
	return v && v.type === 'doc' ? v : null;
}

/** Fields the builder should show right now for these settings. */
export function visibleFields(type: HomeBlockType, settings: Record<string, unknown>): FieldDef[] {
	return BLOCK_MAP[type].fields.filter((f) => !f.when || f.when(settings));
}

let counter = 0;
export function newId(prefix: string): string {
	counter = (counter + 1) % 1e6;
	return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${counter.toString(36)}`;
}

export function newBlock(type: HomeBlockType, overrides: Partial<HomeBlock> & { settings?: Record<string, unknown> } = {}): HomeBlock {
	const def = BLOCK_MAP[type];
	return {
		id: overrides.id ?? newId('b'),
		type,
		title: overrides.title ?? def.title,
		showTitle: overrides.showTitle ?? def.showTitle,
		visibility: overrides.visibility ?? 'members',
		showOn: overrides.showOn ?? 'all',
		collapsible: overrides.collapsible ?? false,
		startCollapsed: overrides.startCollapsed ?? false,
		settings: normalizeSettings(type, overrides.settings ?? {}),
		...(type === 'columns'
			? {
					widths: overrides.widths ?? [1, 1],
					columns: overrides.columns ?? (overrides.widths ?? [1, 1]).map(() => ({ id: newId('c'), blocks: [] }))
				}
			: {})
	};
}
