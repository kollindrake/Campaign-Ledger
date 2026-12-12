<script lang="ts">
	import { page } from '$app/state';

	let { data, children } = $props();
	const base = $derived(`/c/${page.params.campaign}/profile`);
	const tabs = $derived([
		{ href: base, label: 'Profile' },
		{ href: `${base}/security`, label: 'Security' },
		{ href: `${base}/sessions`, label: 'Sessions' },
		{ href: `${base}/preferences`, label: 'Preferences' }
	]);
</script>

<div class="account-page ledger-settings">
	<header class="head">
		<p class="kicker">Your account</p>
		<h1>{data.account.name}</h1>
		<p class="sub">@{data.account.username} · {data.account.roleLabel}</p>
	</header>
	<nav class="tabs" aria-label="Your account">
		{#each tabs as t (t.href)}
			<a href={t.href} aria-current={page.url.pathname === t.href ? 'page' : undefined}>{t.label}</a>
		{/each}
	</nav>
	{@render children()}
</div>

<style>
	.account-page {
		max-width: 64rem;
		margin: 0 auto;
		padding: 1.5rem clamp(1rem, 3vw, 2.5rem) 3rem;
	}
	.head h1 {
		margin: 0.1rem 0 0;
	}
	.sub {
		color: var(--ink-3);
		margin: 0.2rem 0 1rem;
	}
	.tabs {
		display: flex;
		gap: 0.25rem;
		border-bottom: 1px solid var(--rule);
		margin-bottom: 1.5rem;
		overflow-x: auto;
	}
	.tabs a {
		padding: 0.55rem 0.9rem;
		text-decoration: none;
		color: var(--ink-2);
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		white-space: nowrap;
	}
	.tabs a[aria-current='page'] {
		color: var(--ink);
		border-bottom-color: var(--accent-l, #2a9d8f);
		font-weight: 600;
	}
	.tabs a:focus-visible {
		outline: 2px solid var(--accent-l, #2a9d8f);
		outline-offset: -2px;
	}
	.account-page :global(.panel) {
		border: 1px solid var(--rule);
		border-radius: 12px;
		padding: 1.1rem 1.25rem;
		margin-bottom: 1.25rem;
		background: var(--surface, transparent);
	}
	.account-page :global(.panel h2) {
		font-size: 1.1rem;
		margin: 0 0 0.5rem;
	}
	.account-page :global(.flash) {
		padding: 0.55rem 0.8rem;
		border-radius: 8px;
		background: color-mix(in srgb, var(--accent, #2a9d8f) 12%, transparent);
	}
	.account-page :global(.muted) {
		color: var(--ink-3);
	}
</style>
