<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import RelationshipTypeForm from '#lib/components/world/RelationshipTypeForm.svelte';

	let { data, form } = $props();
	let open = $state<string | null>(null);
	const kindLabel = (k: string) => data.kinds.find((x) => x.value === k)?.label ?? k;
	const ends = (kinds: string[]) => (kinds.length ? kinds.map(kindLabel).join(', ') : 'Anything');
	const active = $derived(data.types.filter((t) => !t.archived));
	const archived = $derived(data.types.filter((t) => t.archived));
	const status = $derived(
		form?.saved
			? `Saved “${form.saved}”.${form.relabelled ? ` ${form.relabelled === 1 ? 'One relation' : `${form.relabelled} relations`} now read the new way.` : ''}`
			: form?.archived
				? `Archived “${form.archived}”. Its relations keep it; new relations can’t pick it.`
				: form?.restored
					? `Restored “${form.restored}”.`
					: form?.removed
						? `Deleted “${form.removed}”.`
						: ''
	);
</script>

<svelte:head><title>Relationship Types · Campaign Settings · {data.campaign.name}</title></svelte:head>

<header class="head">
	<h1>Relationship types</h1>
	<p class="lede">Named kinds of relation for {data.world.name}, with how each reads from both ends, which kinds of page it links and the details it records. Relations can also keep a free description.</p>
</header>
<p class="status" role="status">{status}</p>

<div class="layout">
	<section aria-labelledby="types-h">
		<h2 id="types-h" class="visually-hidden">Types</h2>
		<ul class="types">
			{#each active as t (t.id)}
				<li class="panel type tone-{t.tone}">
					<div class="summary">
						<div>
							<h3>{t.name}{#if t.inverseName && t.inverseName !== t.name}<span class="inv">{` / ${t.inverseName}`}</span>{/if}</h3>
							<p class="meta">{ends(t.fromKinds)} → {ends(t.toKinds)}{#if t.inverseName}{' · reads both ways'}{/if}{#if t.fields.length}{` · ${t.fields.map((f) => f.label).join(', ')}`}{/if}</p>
							<p class="meta">{t.used === 1 ? 'Used by 1 relation' : t.used ? `Used by ${t.used} relations` : 'Not used yet'}</p>
						</div>
						<button class="btn small" aria-expanded={open === t.id} onclick={() => (open = open === t.id ? null : t.id)}><Icon name="pencil" size="sm" /> Edit</button>
					</div>
					{#if open === t.id || form?.typeId === t.id && form?.typeError}
						<RelationshipTypeForm type={t} kinds={data.kinds} fieldTypes={data.fieldTypes} tones={data.tones} error={form?.typeId === t.id ? (form?.typeError ?? '') : ''} onDone={() => (open = null)} />
						<div class="danger-zone">
							<form method="POST" action="?/archive" use:enhance><input type="hidden" name="id" value={t.id} /><button class="btn small">Archive</button></form>
							{#if !t.used}<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={t.id} /><button class="btn small danger"><Icon name="trash-2" size="sm" /> Delete</button></form>{/if}
						</div>
					{/if}
				</li>
			{:else}
				<li class="panel">No relationship types yet. Create the first one.</li>
			{/each}
		</ul>
		{#if archived.length}
			<h2 class="sub">Archived</h2>
			<ul class="types">
				{#each archived as t (t.id)}
					<li class="panel type archived">
						<div class="summary">
							<div><h3>{t.name}</h3><p class="meta">{t.used === 1 ? 'Kept by 1 relation' : `Kept by ${t.used} relations`}</p></div>
							<div class="tools">
								<form method="POST" action="?/archive" use:enhance><input type="hidden" name="id" value={t.id} /><input type="hidden" name="restore" value="true" /><button class="btn small">Restore</button></form>
								{#if !t.used}<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={t.id} /><button class="btn small danger">Delete</button></form>{/if}
							</div>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="panel side" aria-labelledby="new-type-h">
		<h2 id="new-type-h">New type</h2>
		<RelationshipTypeForm kinds={data.kinds} fieldTypes={data.fieldTypes} tones={data.tones} error={form?.typeId === 'new' ? (form?.typeError ?? '') : ''} />
	</section>
</div>

<style>
	.head h1 {
		margin: 0 0 0.3rem;
	}
	.lede {
		margin: 0;
		color: var(--ink-2);
		max-width: 46rem;
	}
	.status:empty {
		display: none;
	}
	.status {
		font-weight: 700;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
		gap: 1.2rem;
		align-items: start;
		margin-top: 1rem;
	}
	@media (max-width: 60rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.types {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.panel {
		padding: 0.9rem 1.1rem;
	}
	.type {
		border-left: 4px solid var(--rule-strong);
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}
	.type.tone-ally {
		border-left-color: var(--accent);
	}
	.type.tone-rival {
		border-left-color: var(--hidden);
	}
	.archived {
		opacity: 0.8;
	}
	.summary {
		display: flex;
		justify-content: space-between;
		gap: 0.8rem;
		align-items: start;
	}
	h3 {
		margin: 0;
		font-size: 1.05rem;
	}
	.inv {
		color: var(--ink-2);
		font-weight: 400;
	}
	.meta {
		margin: 0.15rem 0 0;
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	.sub {
		font-size: 1rem;
		margin: 1.4rem 0 0.5rem;
	}
	.side h2 {
		margin-top: 0;
		font-size: 1.15rem;
	}
	.danger-zone,
	.tools {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
</style>
