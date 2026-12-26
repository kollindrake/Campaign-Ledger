<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import RulebookFields from '#lib/components/rules/RulebookFields.svelte';
	import RulebookUpload from '#lib/components/rules/RulebookUpload.svelte';
	import { timeAgo } from '#lib/time';

	let { data, form } = $props();
	const base = $derived(`/c/${data.campaign.slug}`);
	const shelves = $derived([...new Set(data.rulebooks.map((r) => r.shelf).filter(Boolean))]);
	/** shelves in order, books without a shelf first */
	const groups = $derived.by(() => {
		const out: { shelf: string; books: typeof data.rulebooks }[] = [];
		for (const r of data.rulebooks) {
			const g = out.find((x) => x.shelf === r.shelf);
			if (g) g.books.push(r);
			else out.push({ shelf: r.shelf, books: [r] });
		}
		return out;
	});
	let adding = $state(false);
	let editing = $state<string | null>(null);
	let confirming = $state<string | null>(null);
	const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);
</script>

<svelte:head><title>Rules · {data.campaign.name}</title></svelte:head>

<div class="page rules-index">
	<p class="kicker">Library</p>
	<div class="head">
		<h1>Rules</h1>
		{#if data.canManage && !adding}
			<button class="btn primary" onclick={() => (adding = true)}><Icon name="plus" size="md" /> Add rulebook</button>
		{/if}
	</div>
	<p class="lede">The rulebooks for the game system this campaign uses. Open one to read it here, search it and jump between sections.</p>

	{#if form?.done}<p class="notice" role="status">{form.done}</p>{/if}
	{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}

	{#if data.canManage && adding && data.upload}
		<section class="panel add-panel" aria-labelledby="add-rule-h">
			<div class="add-head">
				<h2 id="add-rule-h">Add a rulebook</h2>
				<button class="btn small ghost" onclick={() => (adding = false)}><Icon name="x" size="sm" /> Close</button>
			</div>
			<RulebookUpload slug={data.campaign.slug} maxBytes={data.upload.maxBytes} chunkBytes={data.upload.chunkBytes} {shelves} onadded={() => (adding = false)} />
		</section>
	{/if}

	{#if data.rulebooks.length}
		{#each groups as g (g.shelf)}
			<section class="shelf" aria-label={g.shelf || 'Rulebooks'}>
				{#if g.shelf}<h2>{g.shelf} <span class="count">{g.books.length}</span></h2>{/if}
				<ul class="grid">
					{#each g.books as r (r.id)}
						<li class="book panel">
							<a class="cover" href="{base}/rules/{r.id}" aria-label="Read {r.title}">
								{#if r.coverUrl}<img src={r.coverUrl} alt="" loading="lazy" decoding="async" />{:else}<span class="no-cover"><Icon name="book-open" size={36} /></span>{/if}
							</a>
							<div class="book-body">
								<h3><a href="{base}/rules/{r.id}">{r.title}</a></h3>
								{#if r.gmOnly}<p class="chips"><span class="chip gm">GM only</span></p>{/if}
								{#if r.description}<p class="summary">{r.description}</p>{/if}
								<p class="meta">{r.pages ? `${r.pages} page${r.pages === 1 ? '' : 's'} · ` : ''}{mb(r.bytes)}{data.canManage ? ` · updated ${timeAgo(r.updatedAt)}` : ''}</p>
							</div>
							{#if data.canManage}
								<div class="book-actions">
									<button class="btn small ghost" onclick={() => ((editing = editing === r.id ? null : r.id), (confirming = null))} aria-expanded={editing === r.id}><Icon name="pencil" size="sm" /> Edit</button>
									{#if confirming === r.id}
										<form method="POST" action="?/delete" use:enhance={() => async ({ update }) => { await update(); confirming = null; }}>
											<input type="hidden" name="id" value={r.id} />
											<button class="btn small danger"><Icon name="trash-2" size="sm" /> Delete for good</button>
										</form>
										<button class="btn small ghost" onclick={() => (confirming = null)}>Keep</button>
									{:else}
										<button class="btn small ghost danger" onclick={() => ((confirming = r.id), (editing = null))}><Icon name="trash-2" size="sm" /> Delete</button>
									{/if}
								</div>
								{#if editing === r.id}
									<form class="ledger-form edit" method="POST" action="?/update" use:enhance={() => async ({ result, update }) => { await update({ reset: false }); if (result.type === 'success') editing = null; }}>
										<input type="hidden" name="id" value={r.id} />
										<RulebookFields prefix="edit-{r.id}" title={r.title} description={r.description} shelf={r.shelf} visibility={r.visibility} {shelves} />
										<div class="actions">
											<button class="btn small primary">Save</button>
											<button type="button" class="btn small ghost" onclick={() => (editing = null)}>Cancel</button>
										</div>
									</form>
								{/if}
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	{:else if !adding}
		<div class="empty panel">
			<Icon name="library" size={36} />
			{#if data.canManage}
				<p>No rulebooks yet. Upload the PDFs for your game system and choose which ones players can read.</p>
				<button class="btn primary" onclick={() => (adding = true)}><Icon name="upload" size="md" /> Upload a PDF</button>
			{:else}
				<p>No rulebooks have been shared yet.</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	.rules-index {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: center;
		justify-content: space-between;
	}
	.lede {
		color: var(--ink-2);
		max-width: 46rem;
		margin: 0;
	}
	.notice {
		margin: 0;
		color: var(--tone-ally);
		font-weight: 700;
	}
	.add-panel {
		padding: 1rem 1.1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}
	.add-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.add-head h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.25rem;
	}
	.shelf {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.shelf h2 {
		margin: 0.4rem 0 0;
		font-family: var(--font-display);
		font-size: 1.3rem;
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.count {
		font-family: var(--font-ui);
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--ink-3);
		background: var(--surface-2);
		border-radius: 999px;
		padding: 0.05rem 0.5rem;
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: 1rem;
	}
	.book {
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.cover {
		display: block;
		aspect-ratio: 4 / 3;
		background: color-mix(in srgb, var(--ink) 8%, var(--paper));
		padding: 0.9rem 0.9rem 0;
		overflow: hidden;
	}
	.cover img {
		display: block;
		width: 72%;
		margin: 0 auto;
		aspect-ratio: 3 / 4;
		object-fit: cover;
		object-position: top;
		box-shadow: var(--shadow);
		background: #fff;
		transition: transform 0.15s ease;
	}
	.cover:hover img {
		transform: translateY(-3px);
	}
	.no-cover {
		display: grid;
		place-items: center;
		height: 100%;
		color: var(--ink-3);
		padding-bottom: 0.9rem;
	}
	.book-body {
		padding: 0.7rem 0.85rem 0.4rem;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.book-body h3 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.1rem;
	}
	.book-body h3 a {
		color: inherit;
		text-decoration: none;
	}
	.book-body h3 a:hover {
		text-decoration: underline;
	}
	.chips {
		display: flex;
		gap: 0.3rem;
		margin: 0;
	}
	.summary {
		margin: 0;
		color: var(--ink-2);
		font-size: 0.9rem;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.meta {
		margin: 0;
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.book-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		padding: 0 0.5rem 0.5rem;
		margin-top: auto;
	}
	.edit {
		padding: 0.6rem 0.85rem 0.85rem;
		border-top: 1px solid var(--rule);
	}
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.6rem;
		padding: 2rem 1rem;
		text-align: center;
		color: var(--ink-2);
	}
	.empty p {
		margin: 0;
		max-width: 32rem;
	}
	@media (max-width: 600px) {
		.grid {
			grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
			gap: 0.7rem;
		}
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.lede {
			display: none;
		}
		.shelf {
			gap: 0;
		}
		.shelf h2 {
			font: 600 0.9375rem/1.3 var(--font-ui);
			color: var(--ink-3);
			padding-bottom: 0.5rem;
			border-bottom: 1px solid var(--rule);
		}
		/* a book is a row: cover, title, pages */
		.grid {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
		}
		.book {
			display: grid;
			grid-template-columns: 3.75rem minmax(0, 1fr);
			column-gap: 0.9rem;
			align-items: center;
			padding: 0.75rem 0;
			position: relative;
			border: 0;
			border-bottom: 1px solid var(--rule);
			border-radius: 0;
			background: none;
			overflow: visible;
		}
		.cover {
			aspect-ratio: 3 / 4;
			padding: 0;
			border-radius: 6px;
		}
		.cover img {
			width: 100%;
		}
		.no-cover {
			padding: 0;
		}
		.book-body {
			padding: 0;
		}
		.book-body h3 {
			font: 600 1.0625rem/1.3 var(--font-ui);
		}
		/* the whole row opens the book, except its buttons */
		.book-body h3 a::after {
			content: '';
			position: absolute;
			inset: 0;
		}
		.book-actions,
		.edit {
			position: relative;
			grid-column: 1 / -1;
		}
		.book-actions {
			justify-self: start;
			margin-left: 4.15rem;
			padding: 0.25rem 0 0;
		}
	}
</style>
