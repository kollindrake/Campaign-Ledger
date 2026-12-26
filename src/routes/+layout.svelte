<script lang="ts">
	import '../app.css';
	import '../mobile.css';
	import { onMount } from 'svelte';
	import TooltipHost from '#lib/components/TooltipHost.svelte';
	import { page } from '$app/state';
	let { data, children } = $props();
	// The browser-tab icon for every page. Inside a campaign it follows the
	// theme that page shows (a GM's draft preview included); everywhere else
	// (sign-in, error and 404 pages) the published icon; with none, the Ledger
	// default. Icon files are named by content hash, so a changed icon is a new
	// address and the tab updates as soon as the link changes.
	const siteIcon = $derived.by(() => {
		const d = page.data as { campaign?: { slug?: string }; theme?: { banner?: { favicon?: string | null } } };
		if (d.campaign?.slug && d.theme?.banner) return d.theme.banner.favicon ? `/c/${d.campaign.slug}/theme-assets/${d.theme.banner.favicon}` : null;
		return data.siteIcon ? `/site-icon/${data.siteIcon}` : null;
	});
	// Lets automated checks wait until the page is interactive.
	onMount(() => (document.documentElement.dataset.hydrated = 'true'));
</script>

<svelte:head>
	{#key siteIcon}
		<!-- recreated, not just re-pointed, when the icon changes: some browsers only notice a new element -->
		<link rel="icon" href={siteIcon ?? '/favicon.ico'} sizes={siteIcon ? undefined : '48x48'} />
		{#if !siteIcon}<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any" />{/if}
	{/key}
</svelte:head>

{@render children()}
<TooltipHost />
