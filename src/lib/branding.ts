// Campaign Ledger's own branding: the signature at the foot of every page
// (components/SiteBranding.svelte). One place for the application's name,
// mark, wordmark and sizes. It belongs to the application, not to a campaign:
// nothing here is read from campaign settings or themes, so a campaign's
// logo, banner, cover, site icon, colours and homepage stay independent.
//
// Artwork: src/lib/assets/branding/master/ keeps the supplied originals. The book
// mark below is cropped from ledger-branding-*.webp (the book is identical in
// both) and scaled down to 1x/2x/3x WebP; Vite fingerprints the files, so they
// are served from /_app/immutable/ with a year-long immutable cache.
import book32 from '#lib/assets/branding/ledger-book-32.webp?no-inline';
import book64 from '#lib/assets/branding/ledger-book-64.webp?no-inline';
import book96 from '#lib/assets/branding/ledger-book-96.webp?no-inline';

export const APP_NAME = 'Campaign Ledger';

/** The orange book, 1x/2x/3x for a 32px-tall mark (no upscaling: the master is 372px tall). */
export const BRAND_MARK = {
	src: book32,
	srcset: `${book32} 1x, ${book64} 2x, ${book96} 3x`,
	/** intrinsic proportions of the cropped artwork (371 × 372) */
	width: 371,
	height: 372
} as const;

/**
 * The "Campaign Ledger" lettering from the supplied wordmark artwork, traced
 * cell for cell (it is pixel lettering on a 14.875px grid, so the trace is
 * exact) into one SVG path. Being a vector filled with currentColor, it stays
 * sharp at any size and takes the page's text colour, which is how the light
 * and dark wordmark files differ (white or black lettering, same shapes).
 */
export const BRAND_WORDMARK = {
	viewBox: '0 0 124 14',
	d: 'M61 6H60V5H61V4H62V3H63V5H64V4H65V5H64V6H63V9H64V10H63V11H61ZM91 4H92V3H95V4H96V2H95V1H96V0H98V9H99V10H98V11H96V10H95V11H93V10H92V9H91ZM9 10H8V8H9V7H10V10H12V7H10V6H12V5H9V6H8V5H9V4H10V3H13V4H14V9H15V10H14V11H9ZM30 7H29V6H30V5H31V4H32V8H33V9H34V10H35V6H34V5H33V4H32V3H35V4H36V5H37V9H36V10H35V11H33V10H32V12H33V13H32V14H30ZM1 8H2V9H3V10H5V9H6V10H5V11H1V10H0V2H1V1H2V2H1ZM122 3H123V4H124V6H122V5H121V4H122ZM84 4H85V3H89V4H90V5H89V6H88V7H87V6H88V5H87V4H85V8H86V10H89V9H90V10H89V11H84V10H83V5H84ZM4 3V2H3V1H2V0H5V1H6V0H7V3ZM56 3H58V4H59V5H58V12H57V13H56V14H52V13H51V11H53V12H54V13H56V10H55V11H53V10H52V9H51V5H52V4H53V3H55V4H56ZM23 11H21V5H20V6H19V11H17V6H16V5H17V4H18V3H19V5H20V4H21V3H23V5H24V4H25V3H27V9H28V10H27V11H25V5H24V6H23ZM76 3H75V2H76V1H77V0H78V10H81V9H82V10H81V11H76ZM115 3V4H116V5H115V6H114V5H113V4H111V3ZM39 10H38V8H39V7H40V10H42V7H40V6H42V5H39V6H38V5H39V4H40V3H43V4H44V9H45V10H44V11H39ZM49 9H50V10H49V11H47V7H46V6H47V5H48V4H49ZM111 8H112V10H115V11H110V10H109V5H110V4H111ZM104 3V4H105V3H107V4H108V5H107V12H106V13H105V14H101V13H100V11H102V12H103V13H105V10H104V11H102V10H101V9H100V5H101V4H102V3ZM117 5H118V4H119V3H120V5H121V6H120V9H121V10H120V11H118V6H117ZM56 6H55V5H54V4H53V9H54V10H55V9H56ZM65 3H68V9H69V10H68V11H66V4H65ZM102 9H103V10H104V9H105V6H104V5H103V4H102ZM86 7H87V8H86ZM113 6H114V7H113V8H112V7H113ZM49 2H48V3H47V1H48V0H49ZM115 9H116V10H115ZM93 8H94V9H96V6H95V5H94V4H93ZM6 8H7V9H6Z',
	/** lettering height ÷ book height in the artwork (14 cells × 14.875px ÷ 372px) */
	heightRatio: (14 * 14.875) / 372,
	aspect: 124 / 14
} as const;

/** Sizes in CSS pixels. "compact" applies at 640px wide and below (SiteBranding's media query). */
export const BRAND_SIZES = {
	regular: { logo: 32, gap: 8, padY: 24 },
	compact: { logo: 26, gap: 6, padY: 16 },
	opacity: 0.75
} as const;

/**
 * Pages that give the whole viewport to a workspace and leave the signature
 * out: the map viewer (it fills the window) and the editors' live preview
 * frames (the editor page around them already carries it).
 */
export function brandingHidden(routeId: string | null, search: { get(name: string): string | null }): boolean {
	if (routeId === '/c/[campaign]/maps/[id]') return true;
	if (search.get('appearance') === 'draft' || search.get('homepage') === 'draft') return true;
	return false;
}
