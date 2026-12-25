<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { iconSvg, MARKER_ICON_GROUPS } from '#lib/map/icons';

	let { data, form } = $props();
	const base = $derived(`/c/${data.campaign.slug}`);
	let editing = $state<string | null>(null);
	let adding = $state(false);
</script>

<svelte:head><title>Marker categories · {data.campaign.name}</title></svelte:head>

{#snippet editor(c: { id: string; name: string; description: string; icon: string; color: string } | null)}
	<form class="ledger-form cat-form" method="POST" action="?/save" use:enhance={() => async ({ update, result }) => { await update(); if (result.type === 'success') { editing = null; adding = false; } }}>
		{#if c}<input type="hidden" name="id" value={c.id} />{/if}
		<div class="row">
			<div class="field">
				<label for="cn-{c?.id ?? 'new'}">Name</label>
				<input id="cn-{c?.id ?? 'new'}" name="name" value={c?.name ?? ''} required maxlength="60" />
			</div>
			<div class="field">
				<label for="cc-{c?.id ?? 'new'}">Colour</label>
				<input id="cc-{c?.id ?? 'new'}" name="color" type="color" value={c?.color ?? '#655d52'} />
			</div>
		</div>
		<div class="field">
			<label for="cd-{c?.id ?? 'new'}">Examples or description</label>
			<input id="cd-{c?.id ?? 'new'}" name="description" value={c?.description ?? ''} maxlength="200" />
		</div>
		<fieldset>
			<legend>Icon</legend>
			{#each MARKER_ICON_GROUPS as g (g.label)}
				<p class="group-label">{g.label}</p>
				<div class="icons">
					{#each g.icons as i (i.name)}
						<label class="icon-choice" title={i.label}>
							<input type="radio" name="icon" value={i.name} checked={(c?.icon ?? 'pin') === i.name} />
							<span>{@html iconSvg(i.name, 18)}</span>
							<span class="visually-hidden">{i.label}</span>
						</label>
					{/each}
				</div>
			{/each}
		</fieldset>
		<div class="actions">
			<button class="btn small primary"><Icon name="check" size="sm" /> Save</button>
			<button type="button" class="btn small ghost" onclick={() => ((editing = null), (adding = false))}>Cancel</button>
		</div>
	</form>
{/snippet}

<div class="page cats">
	<p class="kicker"><a href="{base}/maps">Maps</a></p>
	<div class="head">
		<h1>Marker categories</h1>
		{#if !adding}<button class="btn primary" onclick={() => (adding = true)}><Icon name="plus" size="md" /> New category</button>{/if}
	</div>
	<p class="lede">Categories give markers their default icon and colour, and appear in every map’s legend and filters. They are shared by all maps.</p>
	{#if form?.done}<p class="notice" role="status">{form.done}</p>{/if}
	{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}

	{#if adding}<div class="panel pad">{@render editor(null)}</div>{/if}

	<ul class="list">
		{#each data.categories as c, i (c.id)}
			<li class="panel">
				{#if editing === c.id}
					<div class="pad">{@render editor(c)}</div>
				{:else}
					<div class="cat-row">
						<span class="dot" style="background:{c.color}">{@html iconSvg(c.icon, 18, 2.2)}</span>
						<div class="cat-text">
							<strong>{c.name}</strong>
							{#if c.description}<span class="desc">{c.description}</span>{/if}
							<span class="meta">{c.used} marker{c.used === 1 ? '' : 's'}</span>
						</div>
						<div class="cat-actions">
							<form method="POST" action="?/move" use:enhance>
								<input type="hidden" name="id" value={c.id} />
								<button class="icon-only" name="dir" value="up" aria-label="Move {c.name} up" disabled={i === 0}><Icon name="chevron-up" size="md" /></button>
								<button class="icon-only" name="dir" value="down" aria-label="Move {c.name} down" disabled={i === data.categories.length - 1}><Icon name="chevron-down" size="md" /></button>
							</form>
							<button class="btn small ghost" onclick={() => (editing = c.id)}><Icon name="pencil" size="sm" /> Edit</button>
							<form method="POST" action="?/delete" use:enhance>
								<input type="hidden" name="id" value={c.id} />
								<button class="btn small ghost danger" aria-label="Delete {c.name}"><Icon name="trash-2" size="sm" /> Delete</button>
							</form>
						</div>
					</div>
				{/if}
			</li>
		{:else}
			<li class="empty">No marker categories. Markers can still be placed without one.</li>
		{/each}
	</ul>
</div>

<style>
	.cats {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		max-width: 52rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
	}
	.lede {
		margin: 0;
		color: var(--ink-2);
	}
	.notice {
		margin: 0;
		color: var(--tone-ally);
		font-weight: 700;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.pad {
		padding: 0.9rem 1rem;
	}
	.cat-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
		padding: 0.65rem 0.9rem;
	}
	.dot {
		display: grid;
		place-items: center;
		width: 2.2rem;
		height: 2.2rem;
		border-radius: 50%;
		color: #fff;
		flex: none;
	}
	.cat-text {
		flex: 1 1 12rem;
		display: flex;
		flex-direction: column;
	}
	.desc {
		color: var(--ink-2);
		font-size: 0.9rem;
	}
	.meta {
		color: var(--ink-3);
		font-size: 0.8rem;
	}
	.cat-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
	}
	.cat-actions form {
		display: flex;
	}
	.group-label {
		margin: 0.6rem 0 0.25rem;
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.group-label:first-of-type {
		margin-top: 0;
	}
	.icons {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(2.4rem, 1fr));
		gap: 0.25rem;
	}
	.icon-choice {
		display: grid;
		place-items: center;
		height: 2.4rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		cursor: pointer;
		color: var(--ink-2);
	}
	.icon-choice input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.icon-choice:has(input:checked) {
		border-color: var(--accent);
		background: var(--accent-soft, var(--surface-2));
		color: var(--accent);
	}
	.icon-choice:has(input:focus-visible) {
		outline: 2px solid var(--focus);
	}
</style>
