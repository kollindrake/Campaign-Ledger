<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import MarkdownEditor from '#lib/components/markdown/MarkdownEditor.svelte';
	let { data, form } = $props();
	const d = $derived(data.dir);
	const base = $derived(`/admin/worlds/${data.world.id}`);
	let landing = $state('');
	$effect.pre(() => {
		landing = data.dir.landing;
	});
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:head><title>{d.name} · Manage {data.world.name}</title></svelte:head>

<nav class="breadcrumbs" aria-label="Breadcrumb">
	<a href={base}>Knowledge base</a>
	{#each data.path as p (p.id)}<span aria-hidden="true">›</span><a href="{base}/directories/{p.id}">{p.name}</a>{/each}
</nav>
<div class="head">
	<h1><Icon name={d.icon} size={28} /> {d.name}</h1>
	{#if d.archived}<span class="chip">Archived</span>{/if}
	{#if d.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
	<a class="btn ghost" href="/worlds/{data.world.slug}/directories/{d.slug}"><Icon name="book" size={16} /> Landing page</a>
</div>
{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}
{#if form?.saved}<p class="ok" role="status">{form.saved}</p>{/if}

<div class="cols">
	<section class="panel" aria-labelledby="set-h">
		<h2 id="set-h">Settings</h2>
		<form method="POST" action="?/save" class="ledger-form" use:enhance={keep}>
			<div class="field"><label for="d-name">Name</label><input id="d-name" name="name" required maxlength="80" value={d.name} /></div>
			<div class="field">
				<label for="d-slug">Address</label>
				<input id="d-slug" name="slug" maxlength="80" pattern="[a-z0-9][a-z0-9\-]*" value={d.slug} aria-describedby="d-slug-hint" />
				<p class="hint" id="d-slug-hint">/worlds/{data.world.slug}/directories/<em>address</em>. The old address keeps working after a change.</p>
			</div>
			<div class="field"><label for="d-desc">Description</label><input id="d-desc" name="description" maxlength="400" value={d.description} /></div>
			<div class="row">
				<div class="field">
					<label for="d-icon">Icon</label>
					<select id="d-icon" name="icon">{#each data.icons as i (i)}<option value={i} selected={i === d.icon}>{i}</option>{/each}</select>
				</div>
				<div class="field">
					<label for="d-color">Colour</label>
					<input id="d-color" name="color" type="color" value={d.color ?? '#7d7466'} />
				</div>
			</div>
			<div class="row">
				<div class="field">
					<label for="d-kind">New pages default to</label>
					<select id="d-kind" name="defaultKind"><option value="">No default</option>{#each data.kinds as k (k.value)}<option value={k.value} selected={k.value === d.defaultKind}>{k.label}</option>{/each}</select>
				</div>
				<div class="field">
					<label for="d-tpl">Template for new pages</label>
					<select id="d-tpl" name="defaultTemplateId"><option value="">None</option>{#each data.templates as t (t.id)}<option value={t.id} selected={t.id === d.defaultTemplateId}>{t.name} ({t.kind})</option>{/each}</select>
				</div>
				<div class="field">
					<label for="d-sort">Sort pages</label>
					<select id="d-sort" name="sort">{#each data.sorts as s (s.value)}<option value={s.value} selected={s.value === d.sort}>{s.label}</option>{/each}</select>
				</div>
			</div>
			<div class="field">
				<label for="d-vis">Visibility</label>
				<select id="d-vis" name="visibility" aria-describedby="d-vis-hint">
					<option value="members" selected={d.visibility === 'members'}>Shared with players</option>
					<option value="gm" selected={d.visibility === 'gm'}>GM only</option>
				</select>
				<p class="hint" id="d-vis-hint">GM only hides this directory, its subdirectories and every page inside them from players, whatever each page’s own setting.</p>
			</div>
			<label class="check"><input type="hidden" name="showIndex" value="false" /><input type="checkbox" name="showIndex" checked={d.showIndex} /> List its pages and subdirectories on the landing page</label>
			<div class="actions"><button class="btn primary">Save settings</button></div>
		</form>

		<h3>Move</h3>
		<form method="POST" action="?/move" class="ledger-form inline" use:enhance={keep}>
			<label for="d-parent" class="visually-hidden">Move inside</label>
			<select id="d-parent" name="parentId">
				<option value="">Top level</option>
				{#each data.parents as o (o.id)}<option value={o.id} selected={o.id === d.parentId}>{o.label}</option>{/each}
			</select>
			<button class="btn">Move</button>
		</form>

		<h3>Archive</h3>
		<form method="POST" action="?/archive" use:enhance={keep} class="inline">
			{#if d.archived}
				<input type="hidden" name="restore" value="true" />
				<button class="btn">Restore</button>
			{:else}
				<button class="btn">Archive</button>
				<span class="hint">Hides it from players and from the explorer. Pages keep their addresses and links.</span>
			{/if}
		</form>
		{#if data.empty}
			<form method="POST" action="?/delete" use:enhance class="inline"><button class="btn danger">Delete empty directory</button></form>
		{/if}
	</section>

	<div class="side">
		<section class="panel" aria-labelledby="land-h">
			<h2 id="land-h">Landing page text</h2>
			<form method="POST" action="?/landing" class="ledger-form" use:enhance={keep}>
				<MarkdownEditor id="d-landing" name="landing" bind:value={landing} entries={data.mentionable} slug={data.previewSlug} label="Landing page text" />
				<div class="actions"><button class="btn primary">Save text</button></div>
			</form>
		</section>

		{#snippet order(what: 'pages' | 'dirs', items: { id: string; name: string }[])}
			<ol class="order">
				{#each items as it, i (it.id)}
					<li>
						<span>{it.name}</span>
						<form method="POST" action="?/order" use:enhance={keep}>
							{#each items as x (x.id)}<input type="hidden" name="ids" value={x.id} />{/each}
							<input type="hidden" name="id" value={it.id} />
							<input type="hidden" name="what" value={what} />
							<button class="btn ghost small" name="dir" value="up" disabled={i === 0} aria-label="Move {it.name} up"><Icon name="up" size={14} /></button>
							<button class="btn ghost small" name="dir" value="down" disabled={i === items.length - 1} aria-label="Move {it.name} down"><Icon name="down" size={14} /></button>
						</form>
					</li>
				{/each}
			</ol>
		{/snippet}

		{#if data.subdirectories.length}
			<section class="panel" aria-labelledby="sub-h">
				<h2 id="sub-h">Subdirectories</h2>
				{@render order('dirs', data.subdirectories)}
			</section>
		{/if}
		<section class="panel" aria-labelledby="pg-h">
			<h2 id="pg-h">Pages</h2>
			{#if data.pages.length}
				{#if d.sort !== 'manual'}<p class="hint">Moving a page up or down switches this directory to “By hand”.</p>{/if}
				{@render order('pages', data.pages)}
			{:else}<p class="empty">No pages here.</p>{/if}
		</section>
	</div>
</div>

<style>
	.breadcrumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		font-size: 0.9rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 1rem;
	}
	h1 {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		gap: 1.5rem;
		align-items: start;
	}
	@media (max-width: 60rem) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.panel {
		padding: 1rem 1.2rem;
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: 1.2rem;
	}
	h2 {
		font-size: 1.2rem;
		margin: 0 0 0.6rem;
	}
	.inline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
		margin-bottom: 0.6rem;
	}
	.order {
		padding-left: 1.4rem;
	}
	.order li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.order li span {
		flex: 1;
	}
	.order form {
		display: flex;
	}
	.hint {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.ok {
		color: var(--tone-ally);
	}
</style>
