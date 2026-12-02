<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import Icon from '../Icon.svelte';

	// Frame for the world pages (/worlds) and world administration (/admin).
	// Plain Ledger styling: world websites get their own themes in a later
	// phase (see docs/architecture/world-architecture.md, Phase 5).
	let {
		title = null,
		world = null,
		admin = false,
		canAdmin = false,
		viewer,
		viewers,
		children
	}: {
		/** page title; leave out when the page sets its own */
		title?: string | null;
		world?: { id: string; slug: string; name: string } | null;
		admin?: boolean;
		canAdmin?: boolean;
		viewer: { id: string; name: string };
		viewers: { id: string; name: string }[];
		children: Snippet;
	} = $props();
</script>

<svelte:head>{#if title}<title>{title} · Campaign Ledger</title>{/if}</svelte:head>

<a class="skip-link" href="#main">Skip to content</a>
<header class="topbar">
	<nav class="crumbs" aria-label="Site">
		<a class="brand" href="/worlds"><Icon name="globe" size={18} /> Worlds</a>
		{#if world}
			<span aria-hidden="true">/</span>
			<a href="/worlds/{world.slug}" aria-current={!admin && page.url.pathname === `/worlds/${world.slug}` ? 'page' : undefined}>{world.name}</a>
			{#if admin}<span aria-hidden="true">/</span><a href="/admin/worlds/{world.id}">Manage</a>{/if}
		{:else if admin}
			<span aria-hidden="true">/</span><a href="/admin">Manage</a>
		{/if}
	</nav>
	<div class="right">
		{#if world && !admin}
			<form method="GET" action="/worlds/{world.slug}/search" class="find" role="search">
				<label for="world-find" class="visually-hidden">Search {world.name}</label>
				<input id="world-find" name="q" type="search" placeholder="Search this world" value={page.url.pathname.endsWith('/search') ? (page.url.searchParams.get('q') ?? '') : ''} />
			</form>
		{/if}
		{#if world && canAdmin && !admin}<a class="btn ghost" href="/admin/worlds/{world.id}"><Icon name="settings" size={16} /> Manage world</a>{/if}
		{#if world && admin}<a class="btn ghost" href="/worlds/{world.slug}"><Icon name="book" size={16} /> Read</a>{/if}
		<form method="POST" action="/viewer" class="viewer">
			<label for="world-viewer" class="kicker">Viewing as</label>
			<select id="world-viewer" name="viewer" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
				{#each viewers as v (v.id)}<option value={v.id} selected={v.id === viewer.id}>{v.name}</option>{/each}
			</select>
			<input type="hidden" name="from" value={page.url.pathname} />
			<noscript><button class="btn">Switch</button></noscript>
		</form>
	</div>
</header>
<main id="main" class="world-main">
	{@render children()}
</main>

<style>
	.find input {
		width: min(16rem, 50vw);
		padding: 0.4rem 0.6rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
	}
	.topbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding: 0.6rem clamp(1rem, 3vw, 2rem);
		border-bottom: 1px solid var(--rule);
		background: var(--surface);
	}
	.crumbs {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		font-weight: 700;
	}
	.crumbs a {
		color: var(--ink);
		text-decoration: none;
	}
	.crumbs a:hover {
		text-decoration: underline;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-family: var(--font-display);
	}
	.right {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.viewer {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.viewer select {
		min-height: 2.2rem;
		max-width: 12rem;
		border-radius: 6px;
		border: 1px solid var(--rule-strong);
		background: var(--surface);
		color: var(--ink);
	}
	.world-main {
		max-width: 72rem;
		margin: 0 auto;
		padding: clamp(1rem, 3vw, 2rem);
	}
</style>
