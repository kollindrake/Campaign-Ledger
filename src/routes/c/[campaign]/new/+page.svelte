<script lang="ts">
	import EntryForm from '#lib/components/EntryForm.svelte';
	import { KINDS } from '#lib/nav';

	let { data, form } = $props();
	const values = $derived({
		kind: data.kind,
		name: '',
		summary: '',
		body: '',
		visibility: 'members' as const,
		directoryId: data.directoryId,
		tags: '',
		role: 'npc',
		title: '',
		playerId: '',
		affiliationId: '',
		number: '',
		playedOn: new Date().toISOString().slice(0, 10),
		calendar: null,
		timelineType: '',
		relatedIds: []
	});
</script>

<svelte:head><title>New {KINDS[data.kind].singular.toLowerCase()} · {data.campaign.name}</title></svelte:head>

<nav class="crumbs" aria-label="Breadcrumb">
	<a href="/c/{data.campaign.slug}">Dashboard</a>
	<span aria-hidden="true">/</span>
	<a href="/c/{data.campaign.slug}/w">World</a>
</nav>
<h1>New entry</h1>
{#key data.kind}
	<EntryForm canHide={data.canHide} {values} creating options={data.options} kinds={data.kinds} error={form?.error ?? null} uploadAction="?/upload" />
{/key}

<style>
	.crumbs {
		display: flex;
		gap: 0.5rem;
		font-size: 0.875rem;
		color: var(--ink-3);
		margin-bottom: 1rem;
	}
	h1 {
		margin-bottom: 1rem;
	}
	/* the bar at the top already says New entry */
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.crumbs {
			display: none;
		}
		h1 {
			position: absolute;
			clip-path: inset(50%);
		}
	}
</style>
