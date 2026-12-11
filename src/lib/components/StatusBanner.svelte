<script lang="ts">
	import Icon from './Icon.svelte';

	let {
		message,
		onDismiss
	}: {
		message: string;
		onDismiss?: () => void;
	} = $props();
</script>

<div class="status-banner" role="status" aria-live="polite">
	<span class="status-icon" aria-hidden="true">
		<Icon name="check" size={18} />
	</span>
	<p class="status-text">{message}</p>
	{#if onDismiss}
		<button type="button" class="dismiss-btn" onclick={onDismiss} aria-label="Dismiss message">
			<Icon name="close" size={16} />
		</button>
	{/if}
</div>

<style>
	.status-banner {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		padding: 0.65rem 0.65rem 0.65rem 0.9rem;
		border: 1px solid var(--accent-rule);
		border-left: 4px solid var(--accent);
		border-radius: var(--radius-sm);
		background: var(--accent-soft);
		color: var(--ink);
		font-size: 0.9375rem;
	}
	.status-icon {
		display: inline-flex;
		color: var(--accent);
		flex-shrink: 0;
	}
	.status-text {
		flex: 1;
		min-width: 0;
		font-weight: 700;
	}
	.dismiss-btn {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		flex-shrink: 0;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--ink-2);
		cursor: pointer;
		transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
	}
	.dismiss-btn:hover {
		background: color-mix(in srgb, var(--accent) 14%, var(--surface));
		color: var(--ink);
	}
</style>
