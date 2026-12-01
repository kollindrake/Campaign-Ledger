<script lang="ts">
	import { page } from '$app/state';

	// Account controls. Rendered outside the campaign theme scope, so a
	// campaign's colours, fonts and custom CSS can never hide or restyle them.
	let {
		viewer,
		viewers,
		role,
		idPrefix
	}: {
		viewer: { id: string; name: string };
		viewers: { id: string; name: string; roles: string }[];
		role: 'gm' | 'player';
		idPrefix: string;
	} = $props();
</script>

<form class="account" method="POST" action="/viewer">
	<label for="{idPrefix}-viewer" class="kicker">Viewing as</label>
	<select id="{idPrefix}-viewer" name="viewer" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
		{#each viewers as v (v.id)}
			<option value={v.id} selected={v.id === viewer.id}>{v.name} ({v.roles})</option>
		{/each}
	</select>
	<input type="hidden" name="from" value={page.url.pathname} />
	<noscript><button class="btn">Switch</button></noscript>
	<p class="note">{role === 'gm' ? 'Game master: sees GM-only entries and notes.' : 'Player: GM-only entries are hidden.'}</p>
	<a class="signup" href="/signup">Player signup (preview)</a>
</form>

<style>
	/* Fixed Ledger styling: deliberately not themed. */
	.account {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.75rem 0.9rem 0.9rem;
		border-top: 1px solid var(--rule);
		background: var(--paper);
		color: var(--ink);
		font-family: var(--font-ui);
		font-size: 1rem;
		line-height: 1.5;
	}
	select {
		width: 100%;
		min-height: 2.4rem;
		padding: 0.3rem 0.5rem;
		border-radius: 6px;
		border: 1px solid var(--rule-strong);
		background: var(--surface);
	}
	.note {
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	.signup {
		font-size: 0.8125rem;
		color: var(--accent-l);
	}
	@media (prefers-color-scheme: dark) {
		.signup {
			color: var(--focus);
		}
	}
</style>
