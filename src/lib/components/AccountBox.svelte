<script lang="ts">
	import { page } from '$app/state';

	// Account controls. Rendered outside the campaign theme scope, so a
	// campaign's colours, fonts and custom CSS can never hide or restyle them.
	let {
		viewer,
		realRole,
		mode,
		base
	}: {
		viewer: { name: string; username: string; roleLabel: string };
		realRole: 'gm' | 'player';
		mode: 'manage' | 'player';
		base: string;
	} = $props();
	const previewing = $derived(mode === 'player' && realRole === 'gm');
</script>

<div class="account">
	<p class="kicker">Signed in</p>
	<p class="who"><strong>{viewer.name}</strong> <span class="handle">@{viewer.username}</span></p>
	<p class="note">{viewer.roleLabel} · {realRole === 'gm' ? 'game master of this campaign' : 'player'}</p>
	<div class="row">
		{#if realRole === 'gm'}
			<form method="POST" action="{base}/mode">
				<input type="hidden" name="mode" value={previewing ? 'manage' : 'player'} />
				<input type="hidden" name="back" value={page.url.pathname} />
				<button class="btn small" aria-pressed={previewing}>{previewing ? 'Exit player preview' : 'Preview as player'}</button>
			</form>
		{/if}
		<form method="POST" action="/logout">
			<button class="btn small ghost">Sign out</button>
		</form>
	</div>
</div>

<style>
	/* Fixed Ledger styling: deliberately not themed. */
	.account {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.75rem 0.9rem 0.9rem;
		border-top: 1px solid var(--rule);
		background: var(--paper);
		color: var(--ink);
		font-family: var(--font-ui);
		font-size: 1rem;
		line-height: 1.5;
	}
	.who {
		overflow-wrap: anywhere;
	}
	.handle {
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	.note {
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-top: 0.35rem;
	}
</style>
