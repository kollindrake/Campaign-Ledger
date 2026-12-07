<script lang="ts">
	import { page } from '$app/state';
	import TemplateLibrary from '#lib/components/config/TemplateLibrary.svelte';

	let { data, form } = $props();
	const deleted = $derived(page.url.searchParams.get('deleted'));
</script>

<svelte:head><title>Property Kits · Campaign Settings · {data.campaign.name}</title></svelte:head>

<p class="kicker">Templates</p>
<h1>Property Kits</h1>
<p class="lede">
	A reusable set of properties, like the stat block every player character shares. Apply one or several kits to any page, or to many pages at once
	from a kit's page; a property the page already has is never added twice. Kits can also be added to a page template.
</p>
{#if deleted}<p class="notice" role="status">Kit deleted. Properties it already added stay on their pages.</p>{/if}

<TemplateLibrary
	items={data.kits}
	noun={{ one: 'kit', many: 'kits' }}
	usedLabel={{ one: 'page', many: 'pages' }}
	kinds={data.kinds}
	canManage={data.isGm}
	newHref="{data.base}/new"
	exportHref="{data.base}/export.json"
	form={form ?? null}
/>

<style>
	h1 {
		margin: 0.25rem 0 0.3rem;
	}
	.lede {
		margin: 0;
		color: var(--ink-2);
		max-width: 46rem;
	}
	.notice {
		margin: 0.75rem 0 0;
	}
</style>
