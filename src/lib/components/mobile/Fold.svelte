<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';

	// Folds secondary content away behind a labelled row on phones. On larger
	// screens it adds nothing at all: the content is laid out as if this
	// component were not there.
	let {
		label,
		count,
		icon,
		open = $bindable(false),
		class: cls = '',
		children
	}: { label: string; count?: number; icon?: string; open?: boolean; class?: string; children: Snippet } = $props();
	const id = $props.id();

	// A field that stops a form from being sent must be on screen to say why.
	function oninvalid(e: Event) {
		if (open) return;
		open = true;
		const field = e.target as HTMLInputElement;
		setTimeout(() => field.reportValidity());
	}
</script>

<div class="fold {cls}" class:open {@attach (el) => {
	el.addEventListener('invalid', oninvalid, true);
	return () => el.removeEventListener('invalid', oninvalid, true);
}}>
	<button type="button" class="fold-head" aria-expanded={open} aria-controls="{id}-body" onclick={() => (open = !open)}>
		{#if icon}<Icon name={icon} size="md" />{/if}
		<span>{label}</span>
		{#if count}<small>{count}</small>{/if}
		<span class="chev"><Icon name="chevron-down" size="md" /></span>
	</button>
	<div class="fold-body" id="{id}-body">{@render children()}</div>
</div>

<style>
	.fold,
	.fold-body {
		display: contents;
	}
	.fold-head {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.fold {
			display: block;
			min-width: 0;
			border-top: 1px solid var(--rule);
		}
		.fold-head {
			display: flex;
			align-items: center;
			gap: 0.6rem;
			width: 100%;
			min-height: 3rem;
			padding: 0.5rem 0;
			border: 0;
			background: none;
			color: var(--ink);
			font: 600 1rem/1.3 var(--font-ui);
			text-align: left;
			cursor: pointer;
		}
		.fold-head > :global(svg) {
			flex: none;
			color: var(--ink-3);
		}
		small {
			color: var(--ink-3);
			font-size: 0.8125rem;
		}
		.chev {
			margin-left: auto;
			color: var(--ink-3);
			transition: transform 0.15s;
		}
		.open > .fold-head .chev {
			transform: rotate(180deg);
		}
		.fold-body {
			display: none;
		}
		.open > .fold-body {
			display: flex;
			flex-direction: column;
			gap: 0.9rem;
			padding: 0.25rem 0 1.1rem;
		}
		/* the row above already names the section */
		.fold-body > :global(section > .section-heading:first-child .title) {
			display: none;
		}
		.fold-body > :global(section > .section-heading:first-child:not(:has(.actions))) {
			display: none;
		}
	}
</style>
