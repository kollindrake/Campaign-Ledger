<script lang="ts">
	import { enhance } from '$app/forms';
	import TemplateLibrary from '#lib/components/config/TemplateLibrary.svelte';

	let { data, form } = $props();
	let kitId = $state('');
	const kit = $derived(data.kits.find((k) => k.id === kitId));
</script>

<svelte:head><title>Page Templates · Campaign Settings · {data.campaign.name}</title></svelte:head>

<p class="kicker">Templates</p>
<h1>Page Templates</h1>
<p class="lede">
	A complete blueprint for one kind of page: its fields, section headings, starting text, who new pages are visible to, and the directories that start
	with it. Pages remember their template, so a change here reaches every page that uses it, keeping the values already written.
</p>

<TemplateLibrary
	items={data.templates}
	noun={{ one: 'template', many: 'templates' }}
	usedLabel={{ one: 'page', many: 'pages' }}
	kinds={data.kinds}
	canManage
	newHref="{data.base}/new"
	exportHref="{data.base}/export.json"
	form={form && ('message' in form || 'error' in form) ? (form as { message?: string; error?: string }) : null}
>
	{#snippet aside()}
		{#if data.kits.length}
			<section class="panel side" aria-labelledby="kit-h">
				<h2 id="kit-h">Start from a property kit</h2>
				<p class="hint">The kit's properties become the new template's fields. The kit itself stays as it is. To add kits to a template you already have, open it and use "Add property kits".</p>
				<form method="POST" action="?/fromKit" class="ledger-form" use:enhance>
					<div class="field">
						<label for="k-kit">Kit</label>
						<select id="k-kit" name="kitId" bind:value={kitId} required>
							<option value="" disabled>Choose a kit</option>
							{#each data.kits as k (k.id)}<option value={k.id}>{k.name} ({k.count})</option>{/each}
						</select>
					</div>
					<div class="field">
						<label for="k-kind">For pages of kind</label>
						<select id="k-kind" name="kind">
							{#each data.kinds as k (k.value)}<option value={k.value} selected={kit?.kinds[0] === k.value}>{k.label}</option>{/each}
						</select>
					</div>
					{#if form && 'kitError' in form && form.kitError}<p class="form-error" role="alert">{form.kitError}</p>{/if}
					<div class="actions"><button class="btn">Make a template</button></div>
				</form>
			</section>
		{/if}
	{/snippet}
</TemplateLibrary>

<style>
	h1 {
		margin: 0.25rem 0 0.3rem;
	}
	.lede {
		margin: 0;
		color: var(--ink-2);
		max-width: 46rem;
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
</style>
