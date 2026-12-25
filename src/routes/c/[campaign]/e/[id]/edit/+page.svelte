<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import { enhance } from '$app/forms';
	import EntryForm from '#lib/components/EntryForm.svelte';
	import EntryImageEditor from '#lib/components/figure/EntryImageEditor.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { KINDS } from '#lib/nav';

	let { data, form } = $props();
	let confirming = $state(false);
</script>

<svelte:head><title>Edit {data.entry.name} · {data.campaign.name}</title></svelte:head>

<nav class="crumbs" aria-label="Breadcrumb">
	<a href="/c/{data.campaign.slug}/k/{data.entry.kind}">{KINDS[data.entry.kind].label}</a>
	<span aria-hidden="true">/</span>
	<a href="/c/{data.campaign.slug}/e/{entryKey(data.entry)}">{data.entry.name}</a>
</nav>
<h1>Edit {KINDS[data.entry.kind].singular.toLowerCase()}</h1>

<EntryForm values={data.values} creating={false} options={data.options} eventDates={data.eventDates} kinds={[data.entry.kind]} error={form?.error ?? null} uploadAction="?/upload" selfId={data.entry.id} canHide={data.can.hidden} />

<EntryImageEditor
	slug={data.campaign.slug}
	name={data.entry.name}
	summary={data.entry.summary}
	picture={data.image.picture}
	figure={data.image.figure}
	uploads={data.image.uploads}
	error={(form as { imageError?: string } | null)?.imageError ?? null}
	saved={(form as { imageSaved?: string } | null)?.imageSaved ?? null}
/>

{#if data.can.delete}
<section class="danger panel" aria-labelledby="del-h">
	<h2 id="del-h">Delete this entry</h2>
	<p>It disappears for everyone. Links to it stay in other entries and show as “Unknown”; its properties, reminders and timeline elements are kept and come back if it is restored from the {KINDS[data.entry.kind].label} list.</p>
	{#if confirming}
		<form method="POST" action="?/delete" use:enhance class="row">
			<button class="btn danger"><Icon name="trash-2" size="md" /> Yes, delete {data.entry.name}</button>
			<button class="btn ghost" type="button" onclick={() => (confirming = false)}>Cancel</button>
		</form>
	{:else}
		<button class="btn danger" onclick={() => (confirming = true)}><Icon name="trash-2" size="md" /> Delete…</button>
	{/if}
</section>
{/if}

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
	.danger {
		max-width: 52rem;
		margin-top: 2rem;
		padding: 1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		box-shadow: none;
	}
	h2 {
		font-size: 1.2rem;
	}
	.row {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
</style>
