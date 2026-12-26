<script lang="ts">
	import ActivitySection from '#lib/components/sections/ActivitySection.svelte';
	import CalendarsSection from '#lib/components/sections/CalendarsSection.svelte';
	import DirectorySection from '#lib/components/sections/DirectorySection.svelte';
	import FeatureSection from '#lib/components/sections/FeatureSection.svelte';
	import IntroSection from '#lib/components/sections/IntroSection.svelte';
	import LastSessionSection from '#lib/components/sections/LastSessionSection.svelte';
	import RosterSection from '#lib/components/sections/RosterSection.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import CharacterSummary from '#lib/components/character/CharacterSummary.svelte';
	import { getThemeContext } from '#lib/theme-context';
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import HomeView from '#lib/components/home/HomeView.svelte';
	import MobileHome from '#lib/components/mobile/MobileHome.svelte';

	let { data } = $props();

	const theme = getThemeContext();
	const bannerOn = $derived(theme.banner.source !== 'none');
	const c = $derived(data.campaign);
	const sections = $derived(
		data.sections.filter((s) => !(bannerOn && s.type === 'intro' && 'intro' in s && !s.intro.trim()))
	);
	const hasIntro = $derived(sections.some((s) => s.type === 'intro'));
	const firstDirectory = $derived(sections.find((s) => s.type.startsWith('directory'))?.id);
	const featureName = $derived.by(() => {
		for (const s of sections) if ('feature' in s && s.feature) return s.feature.ref.name;
		return undefined;
	});

	// Directory: filter + per-section collapse (remembered per browser).
	let filter = $state('');
	let collapsed = $state<Record<string, boolean>>({});
	const storeKey = $derived(`ledger:collapsed:${c.slug}`);
	onMount(() => {
		try {
			collapsed = JSON.parse(localStorage.getItem(storeKey) ?? '{}');
		} catch {
			collapsed = {};
		}
	});
	function toggle(id: string) {
		collapsed = { ...collapsed, [id]: !collapsed[id] };
		try {
			localStorage.setItem(storeKey, JSON.stringify(collapsed));
		} catch {
			/* storage unavailable */
		}
	}

	// The homepage builder's preview frame asks for a refresh after each saved change.
	onMount(() => {
		if (!data.homeDraft || window.parent === window) return;
		const onMessage = (e: MessageEvent) => {
			if (e.origin !== location.origin || e.source !== window.parent) return;
			if (e.data?.type === 'ledger-homepage-refresh') invalidateAll();
			if (e.data?.type === 'ledger-homepage-focus' && typeof e.data.id === 'string') {
				const el = document.getElementById(e.data.id);
				el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
				el?.animate([{ outline: '3px solid #0b57d0', outlineOffset: '4px' }, { outline: '3px solid transparent', outlineOffset: '4px' }], { duration: 1400 });
			}
		};
		window.addEventListener('message', onMessage);
		window.parent.postMessage({ type: 'ledger-homepage-ready' }, location.origin);
		return () => window.removeEventListener('message', onMessage);
	});

	const span: Record<string, string> = {
		intro: 'full',
		feature: 'main',
		activity: 'side',
		roster: 'full',
		calendars: 'full',
		'directory-characters': 'full',
		'directory-sessions': 'full',
		'last-session': 'full'
	};
</script>

<svelte:head><title>{c.name} · Campaign Ledger</title></svelte:head>

{#if !data.homeDraft}
	<MobileHome base="/c/{c.slug}" canCreate={data.can.create} hasCharacter={!!data.character} bookmarks={data.bookmarks} session={data.phone.session} recent={data.phone.recent} />
{/if}

{#if data.home}
	<div class="home-slot"><HomeView home={data.home} cover={c.cover} slug={c.slug} editable={data.homeDraft} /></div>
	{#if data.character}
		<div class="summary-slot after-home"><CharacterSummary slug={c.slug} character={data.character} /></div>
	{/if}
{:else}
{#if bannerOn}
	<div class="banner-slot" class:narrow={c.layout === 'directory'}>
		<Banner
			banner={theme.banner}
			name={c.name}
			tagline={c.tagline}
			cover={c.cover}
			imageUrl={theme.banner.image ? `/c/${c.slug}/theme-assets/${theme.banner.image}` : null}
		/>
	</div>
{:else if !hasIntro}<h1 class="visually-hidden">{c.name}</h1>{/if}

{#if data.character}
	<div class="summary-slot" class:narrow={c.layout === 'directory'}>
		<CharacterSummary slug={c.slug} character={data.character} />
	</div>
{:else if !data.can.hidden && data.foundry.connected}
	<div class="summary-slot" class:narrow={c.layout === 'directory'}>
		<CharacterSummary slug={c.slug} character={null} />
	</div>
{/if}

<div class="dashboard ledger-dashboard layout-{c.layout}">
	{#each sections as s (s.id)}
		<div class="slot span-{span[s.type]} type-{s.type}">
			{#if s.type === 'intro' && 'intro' in s}
				<IntroSection name={c.name} tagline={s.tagline} intro={s.intro} title={s.title} compact={c.layout !== 'explore'} showTitle={!bannerOn} />
			{:else if s.type === 'feature' && 'feature' in s}
				<FeatureSection id={s.id} title={s.title} feature={s.feature} />
			{:else if s.type === 'activity' && 'rows' in s}
				<ActivitySection id={s.id} title={s.title} rows={s.rows} {featureName} />
			{:else if s.type === 'last-session' && 'lastSession' in s}
				<LastSessionSection id={s.id} title={s.title} session={s.lastSession} />
			{:else if s.type === 'roster' && 'roster' in s}
				<RosterSection id={s.id} title={s.title} roster={s.roster} />
			{:else if s.type === 'calendars' && 'calendars' in s}
				<CalendarsSection id={s.id} title={s.title} calendars={s.calendars} gm={'gm' in s && s.gm} base={'base' in s ? s.base : ''} />
			{:else if s.type === 'directory-characters' || s.type === 'directory-sessions'}
				{#if s.id === firstDirectory}
					<div class="filter">
						<label for="dir-filter">Filter the directory</label>
						<div class="filter-field">
							<Icon name="search" size="md" />
							<input id="dir-filter" type="search" bind:value={filter} placeholder="Character or player name" autocomplete="off" />
						</div>
						<p class="hint">Filters these lists only. For the whole campaign, use Search.</p>
					</div>
				{/if}
				<DirectorySection
					id={s.id}
					title={s.title}
					characters={'characters' in s ? s.characters : undefined}
					sessions={'sessions' in s ? s.sessions : undefined}
					{filter}
					collapsed={!!collapsed[s.id]}
					onToggle={() => toggle(s.id)}
				/>
			{/if}
		</div>
	{/each}
</div>
{/if}

<style>
	.after-home {
		margin: calc(2rem * var(--space, 1)) auto 0;
	}
	.banner-slot,
	.summary-slot {
		max-width: var(--content-w, 92rem);
		margin-bottom: calc(1.5rem * var(--space, 1));
	}
	.narrow {
		max-width: var(--content-w, 52rem);
	}
	.dashboard {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: calc(1.5rem * var(--space, 1));
		max-width: var(--content-w, 92rem);
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.slot {
			/* the page is not a size container here (see the campaign layout) */
			container-type: inline-size;
		}
		.slot :global(.activity) {
			align-self: stretch;
		}
		/* already at the top of the page */
		.slot.type-last-session,
		.slot.type-activity {
			display: none;
		}
		.slot :global(.panel) {
			padding-inline: 0;
			border-width: 1px 0 0;
			border-radius: 0;
			background: none;
		}
	}
	@media (min-width: 1100px) {
		.dashboard {
			grid-template-columns: repeat(12, minmax(0, 1fr));
			gap: calc(1.75rem * var(--space, 1));
		}
		.span-full {
			grid-column: 1 / -1;
		}
		.span-main {
			grid-column: span 7;
		}
		.span-side {
			grid-column: span 5;
		}
	}
	.slot {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	/* Session layout: quiet surfaces so portraits and dates carry the weight. */
	.layout-session {
		gap: calc(2rem * var(--space, 1));
	}
	.layout-session :global(.activity) {
		background: transparent;
		box-shadow: none;
	}

	/* Directory layout: compact and narrow. */
	.layout-directory {
		gap: calc(1.25rem * var(--space, 1));
		max-width: var(--content-w, 52rem);
	}
	.layout-directory .slot {
		grid-column: 1 / -1;
	}

	.filter {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-width: 48rem;
		padding: 0.9rem 1rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
	}
	.filter label {
		font-weight: 700;
	}
	.filter-field {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0 0.7rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink-3);
	}
	.filter-field:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.filter input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		padding: 0.55rem 0;
		color: var(--ink);
	}
	.filter input:focus-visible {
		outline: none;
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		/* the homepage sizes its rows by the width of its container, which on a
		   phone is not <main>: that would trap the fixed bars inside it */
		.home-slot {
			container-type: inline-size;
		}
	}
</style>
