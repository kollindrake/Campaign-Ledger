<script lang="ts">
	import { enhance } from '$app/forms';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { timeAgo } from '#lib/time';

	let { data, form } = $props();
	const s = $derived(data.settings);
	const home = $derived(`/c/${data.campaign.slug}/configuration/appearance/homepage`);
</script>

<svelte:head><title>Public Site · {data.campaign.name}</title></svelte:head>

<div class="page">
	<header>
		<p class="kicker">{data.campaign.name}</p>
		<h1>Public Site</h1>
	</header>
	<p class="intro">
		The front page of this site is open to anyone, signed in or not. It shows the campaign's name and artwork, and the entries staff publish one at a time. Everything else stays private to members.
		<a href="/" target="_blank" rel="noopener">See the public site</a>
	</p>

	<form method="POST" action="?/save" class="ledger-form panel" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<h2>What visitors see</h2>
		<label class="check">
			<input type="checkbox" name="enabled" checked={s.enabled} />
			<span><strong>Public site</strong><small>Off: visitors see only the campaign's name, artwork and Log in. Published entries keep their setting but can't be opened.</small></span>
		</label>
		<label class="check">
			<input type="checkbox" name="showTagline" checked={s.showTagline} />
			<span><strong>Tagline</strong><small>{data.has.tagline ? 'From Campaign Details.' : 'Campaign Details has no tagline yet.'}</small></span>
		</label>
		<label class="check">
			<input type="checkbox" name="showIntro" checked={s.showIntro} />
			<span><strong>Introduction</strong><small>{data.has.intro ? 'The introduction from Campaign Details, in full.' : 'Campaign Details has no introduction yet.'}</small></span>
		</label>
		<label class="check">
			<input type="checkbox" name="useHomepage" checked={s.useHomepage} />
			<span>
				<strong>Homepage rows</strong>
				<small>
					Rows marked “Show on the public site too” in the <a href={home}>homepage builder</a>
					({data.publicRows === 0 ? 'none are marked in the published homepage' : `${data.publicRows} marked in the published homepage`}). Their own text and images become public. Private entries, the calendar and directories are left out.
				</small>
			</span>
		</label>
		<div class="foot">
			<button class="btn primary">Save</button>
			{#if form?.saved}<p role="status">Saved.</p>{/if}
		</div>
	</form>

	<section class="panel list" aria-labelledby="pub-h">
		<h2 id="pub-h">Published entries <span class="chip">{data.published.length}</span></h2>
		{#if data.published.length}
			{#if !s.enabled}<p class="callout">The public site is off, so nobody can open these without signing in.</p>{/if}
			<ul>
				{#each data.published as p (p.ref.id)}<li><EntryLink ref={p.ref} thumb /><span>Published {timeAgo(p.at)}</span></li>{/each}
			</ul>
		{:else}
			<p>Nothing is published. Open an entry and choose <strong>Publish to public site</strong>. That needs the Publish to Public Site permission.</p>
		{/if}
		<p class="note"><Icon name="lock" size="sm" /> A published entry shows its text, summary, pictures and shared fields. GM notes, secrets, relations, player names and links to private entries are never shown.</p>
	</section>
</div>

<style>
	.page {
		display: grid;
		gap: 1.25rem;
		max-width: 48rem;
	}
	.intro {
		color: var(--ink-2);
	}
	form,
	.list {
		padding: 1.25rem 1.4rem;
	}
	h2 {
		font-size: 1.15rem;
	}
	.check {
		align-items: flex-start;
	}
	.check span {
		display: grid;
		gap: 0.15rem;
	}
	small,
	.note {
		color: var(--ink-3);
		font-weight: 400;
		font-size: 0.9rem;
	}
	.note {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.5rem;
	}
	.note > :global(svg) {
		margin-top: 0.25rem;
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	.list {
		display: grid;
		gap: 0.9rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.25rem 1rem;
		padding: 0.55rem 0;
		border-bottom: 1px solid var(--rule);
	}
	li > span:last-child {
		color: var(--ink-3);
		font-size: 0.875rem;
	}
</style>
