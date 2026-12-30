<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { defaultTheme } from '#lib/theme';
	import { setThemeContext } from '#lib/theme-context';

	// The public site's frame: the campaign's name, what visitors can browse,
	// search, and Log in. It wears the campaign's published theme.
	let { data, children } = $props();
	setThemeContext({
		get banner() {
			return data.site.banner;
		},
		sidebar: defaultTheme().sidebar, // the public site has no sidebar card
		preview: false
	});

	// signing in from an entry opens the member's page of the same entry
	const memberHref = $derived((page.data as { memberHref?: string }).memberHref ?? null);
	const loginHref = $derived(memberHref ? `/login?next=${encodeURIComponent(memberHref)}` : '/login');
	let menu = $state(false);
	afterNavigate(() => (menu = false));
	const here = (href: string) => (page.url.pathname === href ? 'page' : undefined);
</script>

{#if page.error}
	{@render children()}
{:else}
	<div class="public themed" data-ledger-theme={data.site.scope}>
		<a class="skip-link" href="#main">Skip to content</a>
		<header class="bar">
			<a class="name" href="/" aria-current={here('/')}>{data.site.name}</a>
			<div class="actions">
				{#if data.site.nav.length}
					<button type="button" class="icon-only menu" aria-expanded={menu} aria-controls="public-nav" aria-label={menu ? 'Close menu' : 'Open menu'} onclick={() => (menu = !menu)}><Icon name={menu ? 'x' : 'menu'} size="md" /></button>
				{/if}
				{#if data.campaignHref}
					<a class="btn primary" href={memberHref ?? data.campaignHref}><Icon name="book-open" size="md" /> {memberHref ? 'Open in campaign' : 'Go to campaign'}</a>
				{:else}
					<a class="btn primary" href={loginHref}><Icon name="log-in" size="md" /> Log in</a>
				{/if}
			</div>
			{#if data.site.nav.length}
				<nav id="public-nav" class:open={menu} aria-label="Public pages">
					<ul>
						{#each data.site.nav as n (n.kind)}
							<li><a href={n.href} aria-current={here(n.href)}><Icon name={n.icon} size="sm" /> {n.label}</a></li>
						{/each}
						<li><a href="/search" aria-current={here('/search')}><Icon name="search" size="sm" /> Search</a></li>
					</ul>
				</nav>
			{/if}
		</header>
		<main id="main" tabindex="-1" class="ledger-backdrop"><div class="inner">{@render children()}</div></main>
		<footer>
			<span>{data.site.name}</span>
			{#if data.setupLink}<a href="/setup">Set up the Master User account</a>{/if}
		</footer>
		{@html `<style data-ledger-theme-css>${data.site.css}</style>`}
	</div>
{/if}

<style>
	.public {
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background: var(--paper);
		color: var(--ink);
	}
	.bar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem 1.5rem;
		padding: 0.7rem clamp(1rem, 4vw, 2.5rem);
		background: var(--surface-3);
		border-bottom: calc(var(--wall-w) * 2) solid var(--wall);
	}
	.name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 1.15rem;
		color: var(--ink);
		text-decoration: none;
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.name:hover {
		text-decoration: underline;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		margin-left: auto;
		order: 3;
	}
	.menu {
		display: none;
	}
	nav {
		order: 2;
	}
	nav ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
	}
	nav a {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 2.5rem;
		padding: 0 0.7rem;
		border-radius: var(--radius-sm);
		color: var(--ink-2);
		text-decoration: none;
	}
	nav a:hover {
		background: var(--surface-2);
		color: var(--ink);
	}
	nav a[aria-current='page'] {
		color: var(--ink);
		font-weight: 700;
		box-shadow: inset 0 -3px 0 var(--accent);
	}
	main {
		flex: 1 0 auto;
		outline: none;
	}
	.inner {
		max-width: 72rem;
		margin: 0 auto;
		--main-pad-x: clamp(1rem, 4vw, 2.5rem);
		--main-pad-top: clamp(1rem, 3vw, 2rem);
		padding: var(--main-pad-top) var(--main-pad-x) 4rem;
	}
	footer {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.5rem 1.5rem;
		padding: 1rem clamp(1rem, 4vw, 2.5rem);
		border-top: 1px solid var(--rule);
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	@media (max-width: 760px) {
		.menu {
			display: inline-grid;
			width: 2.75rem;
			height: 2.75rem;
			border: var(--wall-w) solid var(--rule-strong);
		}
		nav {
			order: 4;
			flex-basis: 100%;
			display: none;
		}
		nav.open {
			display: block;
		}
		nav ul {
			flex-direction: column;
		}
		nav a {
			width: 100%;
			min-height: 2.75rem;
		}
	}
</style>
