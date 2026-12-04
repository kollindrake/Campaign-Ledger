<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';

	let { data, form } = $props();
	const base = $derived(`/c/${data.campaign.slug}/configuration/structure/templates`);
	let kitId = $state('');
	const kit = $derived(data.kits.find((k) => k.id === kitId));
</script>

<svelte:head><title>Page Templates · Configuration · {data.campaign.name}</title></svelte:head>

<header class="head">
	<div>
		<h1>Page templates</h1>
		<p class="lede">Fields, section headings and starting text for a kind of page. Pages remember their template: change it here and every page that uses it gets the change, keeping the values already written.</p>
	</div>
	<a class="btn primary" href="{base}/new"><Icon name="plus" size={16} /> New template</a>
</header>

<div class="layout">
	<ul class="list">
		{#each data.templates as t (t.id)}
			<li class="panel" class:archived={t.archived}>
				<a class="name" href="{base}/{t.id}">{t.name}</a>
				<span class="chip">{t.kind}</span>
				{#if t.archived}<span class="chip gm">Archived</span>{/if}
				<p class="meta">{t.fields === 1 ? '1 field' : `${t.fields} fields`} · {t.used === 1 ? 'used by 1 page' : `used by ${t.used} pages`}{t.description ? ` · ${t.description}` : ''}</p>
			</li>
		{:else}
			<li class="panel empty">No templates yet. Start one, or copy a property kit from one of this world’s campaigns.</li>
		{/each}
	</ul>

	{#if data.kits.length}
		<section class="panel side" aria-labelledby="kit-h">
			<h2 id="kit-h">Copy a property kit</h2>
			<p class="hint">Kits stay in their campaign and keep working; the copy becomes a world template.</p>
			<form method="POST" action="?/fromKit" class="ledger-form" use:enhance>
				<div class="field">
					<label for="k-kit">Kit</label>
					<select id="k-kit" name="kitId" bind:value={kitId} required>
						<option value="" disabled>Choose a kit</option>
						{#each data.kits as k (k.id)}<option value={k.id}>{k.name} · {k.campaign} ({k.count})</option>{/each}
					</select>
				</div>
				<div class="field">
					<label for="k-kind">For pages of kind</label>
					<select id="k-kind" name="kind">
						{#each data.kinds as k (k.value)}<option value={k.value} selected={kit?.kinds[0] === k.value}>{k.label}</option>{/each}
					</select>
				</div>
				{#if form?.kitError}<p class="form-error" role="alert">{form.kitError}</p>{/if}
				<div class="actions"><button class="btn">Copy into a template</button></div>
			</form>
		</section>
	{/if}
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 1rem;
		align-items: start;
	}
	h1 {
		margin: 0 0 0.3rem;
	}
	.lede {
		margin: 0;
		color: var(--ink-2);
		max-width: 46rem;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
		gap: 1.2rem;
		align-items: start;
		margin-top: 1.2rem;
	}
	@media (max-width: 60rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.list li {
		padding: 0.8rem 1rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.6rem;
		align-items: center;
	}
	.archived {
		opacity: 0.75;
	}
	.name {
		font-weight: 700;
		font-size: 1.05rem;
	}
	.meta {
		width: 100%;
		margin: 0;
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	.side {
		padding: 1rem 1.1rem;
	}
	.side h2 {
		margin: 0 0 0.3rem;
		font-size: 1.15rem;
	}
	.hint {
		color: var(--ink-3);
		font-size: 0.875rem;
		margin: 0 0 0.6rem;
	}
	.empty {
		color: var(--ink-3);
	}
</style>
