<script lang="ts">
	import { page } from '$app/state';
	import PdfViewer from '#lib/components/rules/PdfViewer.svelte';

	let { data } = $props();
	const startPage = $derived.by(() => {
		const n = Number(page.url.searchParams.get('page'));
		return Number.isInteger(n) && n > 0 ? n : null;
	});
	const find = $derived(page.url.searchParams.get('find')?.slice(0, 100) ?? '');
</script>

<svelte:head><title>{data.rulebook.title} · Rules · {data.campaign.name}</title></svelte:head>

{#key data.rulebook.id}
	<PdfViewer
		id={data.rulebook.id}
		title={data.rulebook.title}
		fileUrl={data.rulebook.fileUrl}
		backHref="/c/{data.campaign.slug}/rules"
		gmOnly={data.rulebook.gmOnly}
		{startPage}
		{find}
	/>
{/key}
