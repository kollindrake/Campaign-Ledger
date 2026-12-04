<script lang="ts">
	import { page } from '$app/state';

	// Campaign settings navigation: Dashboard Settings, Theme, Homepage Builder
	// and Directory Manager (the knowledge base hierarchy).
	let { slug }: { slug: string } = $props();
	const tabs = $derived([
		// configuration: Game Masters only (Assistant Game Masters get Directory Manager)
		...(page.data.canConfigure
			? [
					{ href: `/c/${slug}/settings`, label: 'Dashboard Settings', nested: false },
					{ href: `/c/${slug}/appearance`, label: 'Theme', nested: false },
					{ href: `/c/${slug}/appearance/homepage`, label: 'Homepage Builder', nested: false }
				]
			: []),
		{ href: `/c/${slug}/appearance/directory`, label: 'Directory Manager', nested: true },
		// Configuration → User Management, Game Masters only (the page itself checks on the server)
		...(page.data.canManageUsers ? [{ href: `/c/${slug}/settings/users`, label: 'User Management', nested: false }] : [])
	]);
</script>

<nav class="admin-tabs" aria-label="Campaign settings">
	<span class="crumb">Campaign settings</span>
	{#each tabs as t (t.href)}
		<a href={t.href} aria-current={page.url.pathname === t.href || (t.nested && page.url.pathname.startsWith(`${t.href}/`)) ? 'page' : undefined}>{t.label}</a>
	{/each}
</nav>

<style>
	.admin-tabs {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
		margin-bottom: 1rem;
		padding-bottom: 0.5rem;
		border-bottom: 1px solid var(--rule);
	}
	.crumb {
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-3);
		margin-right: 0.5rem;
	}
	a {
		padding: 0.35rem 0.75rem;
		border-radius: 999px;
		font-weight: 700;
		font-size: 0.875rem;
		color: var(--ink-2);
		text-decoration: none;
	}
	a:hover {
		background: var(--surface-2);
	}
	a[aria-current='page'] {
		background: var(--accent-soft);
		color: var(--accent);
	}
</style>
