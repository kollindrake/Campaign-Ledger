<script lang="ts">
	import Icon from '../Icon.svelte';
	import type { SyncStatus } from '#lib/types';

	let { status }: { status: SyncStatus | 'unlinked' } = $props();

	const LABELS: Record<SyncStatus | 'unlinked', string> = {
		ok: 'Up to date',
		pending: 'Fetching',
		offline: 'Foundry offline',
		error: 'Sync failed',
		missing: 'Not found in Foundry',
		forbidden: 'No access in Foundry',
		unlinked: 'Not linked'
	};
	const tone = $derived(status === 'ok' ? 'good' : status === 'pending' || status === 'unlinked' ? 'quiet' : status === 'offline' || status === 'error' ? 'warn' : 'bad');
</script>

<span class="badge {tone}">
	<Icon name={status === 'ok' ? 'check' : status === 'pending' ? 'refresh-cw' : status === 'unlinked' ? 'link' : 'triangle-alert'} size="sm" />
	{LABELS[status]}
</span>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.1rem 0.55rem 0.1rem 0.4rem;
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 700;
		white-space: nowrap;
		font-family: var(--font-ui);
	}
	.good {
		background: color-mix(in srgb, var(--tone-ally) 14%, var(--surface));
		color: color-mix(in srgb, var(--tone-ally) 80%, var(--ink));
	}
	.warn {
		background: color-mix(in srgb, var(--warn) 18%, var(--surface));
		color: color-mix(in srgb, var(--warn) 85%, var(--ink));
	}
	.bad {
		background: color-mix(in srgb, var(--hidden) 16%, var(--surface));
		color: var(--hidden);
	}
	.quiet {
		background: var(--surface-2);
		color: var(--ink-2);
	}
</style>
