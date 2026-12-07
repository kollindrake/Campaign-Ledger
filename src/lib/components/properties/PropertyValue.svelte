<script lang="ts">
	import { enhance } from '$app/forms';
	import EntryLink from '../EntryLink.svelte';
	import Icon from '../Icon.svelte';
	import RichText from '../RichText.svelte';
	import type { PropView } from './types';

	// Shows a property's value, and lets someone with permission change it in
	// place (numbers, checkboxes, dropdowns and short text). Calculated values
	// (formulas) are read-only and show their error when they can't be worked out.
	let { p, editable, compact = false }: { p: PropView; editable: boolean; compact?: boolean } = $props();
	let form = $state<HTMLFormElement>();
	let busy = $state(false);
	const inline = $derived(editable && ['number', 'checkbox', 'dropdown', 'text'].includes(p.type));
	const submit = () => {
		if (!busy) form?.requestSubmit();
	};
	const uid = $props.id();
</script>

{#if p.error}
	<span class="err" title={p.error.message}><Icon name="triangle-alert" size="sm" /><span class="msg">{p.error.code === 'hidden' ? 'Hidden' : p.error.message}</span></span>
{:else if inline}
	<form
		bind:this={form}
		method="POST"
		action="?/propValue"
		class="inline"
		aria-busy={busy}
		use:enhance={({ cancel }) => {
			// Enter submits and the change event that follows would submit again
			if (busy) return cancel();
			busy = true;
			return async ({ update }) => {
				await update({ reset: false, invalidateAll: true });
				busy = false;
			};
		}}
	>
		<input type="hidden" name="id" value={p.id} />
		{#if p.type === 'number'}
			<input id="{uid}-v" class="num" name="value" type="number" step="any" value={p.value ?? ''} min={p.min ?? undefined} max={p.max ?? undefined} aria-label={p.name} onchange={submit} />
			{#if p.max !== null}<span class="of">/ {p.max}</span>{/if}
		{:else if p.type === 'checkbox'}
			<input id="{uid}-v" name="value" type="checkbox" checked={p.value === true} aria-label={p.name} onchange={submit} />
		{:else if p.type === 'dropdown'}
			<select id="{uid}-v" name="value" value={p.value ?? ''} aria-label={p.name} onchange={submit}>
				<option value="">—</option>
				{#each p.options as o}<option value={o}>{o}</option>{/each}
			</select>
		{:else}
			<input id="{uid}-v" name="value" value={p.value ?? ''} aria-label={p.name} onchange={submit} maxlength="500" />
		{/if}
	</form>
{:else if p.type === 'entry'}
	{#if p.ref === 'unknown'}<span class="muted">Unknown</span>{:else if p.ref}<EntryLink ref={p.ref} />{:else}<span class="muted">—</span>{/if}
{:else if p.type === 'paragraph'}
	{#if p.paragraph}<div class="para" class:compact><RichText body={p.paragraph} /></div>{:else}<span class="muted">—</span>{/if}
{:else if p.type === 'checkbox'}
	<span>{p.value ? 'Yes' : 'No'}</span>
{:else}
	<span class="val">{p.display || '—'}{#if p.type === 'number' && p.max !== null && p.display}<span class="of"> / {p.max}</span>{/if}</span>
{/if}

<style>
	.inline {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.inline input:not([type='checkbox']),
	.inline select {
		padding: 0.25rem 0.4rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		max-width: 14rem;
	}
	.inline input[type='checkbox'] {
		width: 1.15rem;
		height: 1.15rem;
	}
	.num {
		width: 5.5rem;
	}
	.of,
	.muted {
		color: var(--ink-3);
		font-weight: 400;
	}
	.err {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--hidden);
		font-weight: 700;
		font-size: 0.875rem;
	}
	.val {
		font-weight: 700;
	}
	.para {
		font-family: var(--font-lore);
	}
	.para.compact :global(p) {
		font-size: 0.9rem;
	}
</style>
