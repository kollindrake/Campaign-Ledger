<script lang="ts">
	import { page } from '$app/state';
	import WorldShell from '#lib/components/world/WorldShell.svelte';
	let { data, children } = $props();
	const base = $derived(`/admin/worlds/${data.world.id}`);
	const tabs = $derived([
		{ href: `${data.home}/configuration/structure/directories`, label: 'Directory Manager', match: (p: string) => p.startsWith(`${base}/pages`) },
		{ href: `${data.home}/configuration/structure/templates/pages`, label: 'Page Templates', match: () => false },
		{ href: `${data.home}/configuration/structure/relationship-types`, label: 'Relationship Types', match: () => false }
	]);
</script>

<WorldShell world={data.world} admin home={data.home} viewer={data.viewer} viewers={data.viewers}>
	<nav class="admin-tabs" aria-label="World administration">
		{#each tabs as t (t.href)}<a href={t.href} aria-current={t.match(page.url.pathname) ? 'page' : undefined}>{t.label}</a>{/each}
	</nav>
	{@render children()}
</WorldShell>

<style>
	.admin-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		max-width: 72rem;
		margin: 0 auto 1rem;
		border-bottom: 1px solid var(--rule);
	}
	.admin-tabs a {
		padding: 0.5rem 0;
		color: var(--ink-2);
		font-weight: 700;
		text-decoration: none;
		border-bottom: 3px solid transparent;
	}
	.admin-tabs a:hover {
		color: var(--ink);
	}
	.admin-tabs a[aria-current='page'] {
		color: var(--ink);
		border-bottom-color: var(--accent);
	}
</style>
