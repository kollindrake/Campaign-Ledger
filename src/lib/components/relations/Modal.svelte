<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../Icon.svelte';

	// A native modal <dialog>: focus is trapped and Escape closes it.
	let { open, title, onClose, wide = false, children }: { open: boolean; title: string; onClose: () => void; wide?: boolean; children: Snippet } = $props();
	let el: HTMLDialogElement;
	const uid = $props.id();

	$effect(() => {
		if (open && !el.open) el.showModal();
		else if (!open && el.open) el.close();
	});
</script>

<dialog bind:this={el} class="modal panel" class:wide aria-labelledby="{uid}-t" onclose={onClose} onclick={(e) => e.target === el && el.close()}>
	{#if open}
		<header>
			<h2 id="{uid}-t">{title}</h2>
			<button class="x" type="button" aria-label="Close" onclick={() => el.close()}><Icon name="x" size="nav" /></button>
		</header>
		<div class="body">{@render children()}</div>
	{/if}
</dialog>

<style>
	.modal {
		width: min(44rem, calc(100vw - 2rem));
		max-height: calc(100vh - 2rem);
		padding: 0;
		color: var(--ink);
		overflow: auto;
	}
	.modal.wide {
		width: min(64rem, calc(100vw - 2rem));
	}
	.modal::backdrop {
		background: rgb(10 8 6 / 0.45);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.9rem 1.1rem 0.4rem;
	}
	h2 {
		font-size: 1.35rem;
	}
	.x {
		display: grid;
		place-items: center;
		width: 2.4rem;
		height: 2.4rem;
		border: 0;
		background: transparent;
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.x:hover {
		background: var(--surface-2);
	}
	.body {
		padding: 0.4rem 1.1rem 1.1rem;
	}
</style>
