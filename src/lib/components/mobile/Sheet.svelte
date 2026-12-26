<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { phone } from '#lib/mobile/viewport';

	// A panel that slides up from the bottom of a phone screen: a title bar with
	// Close, a part that scrolls, and an optional part that stays in view.
	let { title, scope, children, foot }: { title: string; /** campaign id, for its theme */ scope: string; children: Snippet; foot?: Snippet } = $props();

	let dialog = $state<HTMLDialogElement>();
	let returnTo: HTMLElement | null = null;
	export function open() {
		returnTo = document.activeElement as HTMLElement | null;
		dialog?.showModal();
	}
	export function close() {
		if (dialog?.open) dialog.close();
	}
	// turned to a size with the desktop layout: don't leave a hidden dialog holding the page
	$effect(() => {
		if (!phone.current) close();
	});
</script>

<dialog bind:this={dialog} class="sheet" aria-label={title} onclick={(e) => e.target === dialog && close()} onclose={() => returnTo?.focus?.()}>
	<div class="inner themed" data-ledger-theme={scope}>
		<header>
			<h2>{title}</h2>
			<button type="button" onclick={close} aria-label="Close {title}"><Icon name="x" size="nav" /></button>
		</header>
		<div class="body">{@render children()}</div>
		{#if foot}<div class="foot">{@render foot()}</div>{/if}
	</div>
</dialog>

<style>
	.sheet {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.sheet[open] {
			display: block;
		}
		.sheet {
			position: fixed;
			inset: auto 0 0;
			width: 100%;
			max-width: 34rem;
			max-height: min(88dvh, 44rem);
			margin: 0 auto;
			padding: 0;
			border: 0;
			border-top: 1px solid var(--rule-strong);
			border-radius: 14px 14px 0 0;
			background: var(--surface);
			color: var(--ink);
			overflow: hidden;
			animation: rise 0.2s ease-out;
		}
		.sheet::backdrop {
			background: rgb(0 0 0 / 0.65);
		}
		.inner {
			display: flex;
			flex-direction: column;
			max-height: min(88dvh, 44rem);
			background: var(--surface);
		}
		header {
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding: 0.4rem 0.4rem 0.4rem 1.1rem;
		}
		h2 {
			font-size: 1.25rem;
		}
		header button {
			display: grid;
			place-items: center;
			width: 2.75rem;
			height: 2.75rem;
			border: 0;
			background: none;
			color: var(--ink-2);
			cursor: pointer;
		}
		.body {
			flex: 1;
			min-height: 0;
			overflow-y: auto;
			overscroll-behavior: contain;
			padding: 0 0.75rem 1rem;
		}
		.foot {
			border-top: 1px solid var(--rule);
			padding-bottom: env(safe-area-inset-bottom);
		}
		@keyframes rise {
			from {
				transform: translateY(2rem);
				opacity: 0;
			}
		}
	}
</style>
