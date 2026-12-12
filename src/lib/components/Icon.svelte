<script lang="ts">
	// The one icon component. Every icon is Lucide (https://lucide.dev), looked
	// up through #lib/icons/registry. Icons take the colour of the text around
	// them (currentColor), so they follow campaign themes.
	//
	// size: 'sm' 16 (small controls), 'md' 18 (default), 'nav' 20 (navigation),
	// 'lg' 24 (decorative), or a number of pixels.
	import { ICON_SIZE, ICON_STROKE, canonicalIcon, iconMarkup, iconNode, isBundledIcon, type IconName, type IconSize } from '#lib/icons/registry';
	import { iconState } from '#lib/icons/state.svelte';
	import { loadAllIcons } from '#lib/icons/lucide-all';

	let {
		name,
		size = 'md',
		label,
		strokeWidth = ICON_STROKE,
		filled = false,
		class: cls = ''
	}: {
		/** a Lucide id (or an older Campaign Ledger name, see ALIASES) */
		name: IconName | (string & {}) | null | undefined;
		size?: IconSize;
		/** spoken name when the icon carries meaning on its own; otherwise it is hidden from screen readers */
		label?: string;
		strokeWidth?: number;
		filled?: boolean;
		class?: string;
	} = $props();

	const px = $derived(typeof size === 'number' ? size : ICON_SIZE[size]);
	const node = $derived((iconState.loaded, iconNode(name)));
	const fill = $derived(filled || name === 'bookmark-fill');

	$effect(() => {
		// a picked icon outside the bundled set: fetch the full set once
		if (!node && name && !isBundledIcon(name)) loadAllIcons();
	});
</script>

<!-- Stroke, fill and line caps come from the .icon rule in app.css (zero
     specificity, like the attributes they replace), so each icon in the page
     carries only what differs: size, a non-default stroke width, filled. -->
<svg
	class="icon {cls}"
	class:filled={fill}
	data-icon={canonicalIcon(name) || undefined}
	width={px}
	height={px}
	viewBox="0 0 24 24"
	style={strokeWidth === ICON_STROKE ? undefined : `stroke-width: ${strokeWidth}`}
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}>{#if node}{@html iconMarkup(node)}{/if}</svg>

