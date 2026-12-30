<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import IconPicker from '#lib/components/IconPicker.svelte';
	import PermissionPanel from '#lib/components/config/DirectoryPermissions.svelte';
	import MarkdownEditor from '#lib/components/markdown/MarkdownEditor.svelte';
	let { data, form } = $props();
	const d = $derived(data.dir);
	const slug = $derived(data.campaign.slug);
	const manager = $derived(`/c/${slug}/configuration/structure/directories`);
	let landing = $state('');
	let pickColor = $state<string | null>(null);
	$effect.pre(() => {
		landing = data.dir.landing;
		pickColor = data.dir.color;
	});
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:head><title>{d.name} · Directory Manager · {data.campaign.name}</title></svelte:head>

<div class="page">
	<nav class="breadcrumbs" aria-label="Breadcrumb">
		<a href={manager}>Directory Manager</a>
		{#each data.path as p (p.id)}<span aria-hidden="true">›</span><a href="{manager}/{p.id}">{p.name}</a>{/each}
	</nav>
	<div class="head">
		<h1 style:--dir-color={d.color}><span class="icon"><Icon name={d.icon} size="lg" /></span> {d.name}</h1>
		{#if d.archived}<span class="chip">Archived</span>{/if}
		{#if data.permissions.private && !d.archived}<span class="chip gm">Private</span>{/if}
		<a class="btn ghost" href="/c/{slug}/w/{d.slug}"><Icon name="book-open" size="sm" /> Open landing page</a>
		{#if data.can.create && !d.archived}<a class="btn ghost" href="/c/{slug}/new?directory={d.id}"><Icon name="file-plus" size="sm" /> New entry here</a>{/if}
	</div>
	{#if form && 'error' in form && form.error}<p class="form-error" role="alert">{form.error}</p>{/if}
	{#if form && 'saved' in form && form.saved}<p class="ok" role="status">{form.saved}</p>{/if}

	<PermissionPanel panel={data.permissions} can={data.can} name={d.name} {manager} {slug} focus={data.focus} saved={form && 'permissionsSaved' in form ? form.permissionsSaved : null} error={form && 'permissionsError' in form ? form.permissionsError : null} />

	<div class="cols" class:single={!data.can.manage}>
		{#if data.can.manage}
		<section class="panel" aria-labelledby="set-h">
			<h2 id="set-h">Settings</h2>
			<form method="POST" action="?/save" class="ledger-form" use:enhance={keep}>
				<div class="field"><label for="d-name">Name</label><input id="d-name" name="name" required maxlength="80" value={d.name} /></div>
				<div class="field">
					<label for="d-slug">Address</label>
					<input id="d-slug" name="slug" maxlength="80" pattern="[a-z0-9][a-z0-9\-]*" value={d.slug} aria-describedby="d-slug-hint" />
					<p class="hint" id="d-slug-hint">/c/{slug}/w/<em>address</em>. The old address keeps working after a change.</p>
				</div>
				<div class="field"><label for="d-desc">Description</label><input id="d-desc" name="description" maxlength="400" value={d.description} /></div>
				<div class="row">
					<div class="field">
						<label for="d-icon">Icon</label>
						<IconPicker id="d-icon" value={d.icon} color={pickColor} />
					</div>
					<div class="field">
						<label for="d-color">Colour</label>
						<input id="d-color" name="color" type="color" value={d.color ?? '#7d7466'} oninput={(e) => (pickColor = e.currentTarget.value)} />
					</div>
				</div>
				<fieldset>
					<legend>New entries made here</legend>
					<div class="row">
						<div class="field">
							<label for="d-kind">Kind</label>
							<select id="d-kind" name="defaultKind"><option value="">No default (article)</option>{#each data.kinds as k (k.value)}<option value={k.value} selected={k.value === d.defaultKind}>{k.label}</option>{/each}</select>
						</div>
						<div class="field">
							<label for="d-tpl">Page template</label>
							<select id="d-tpl" name="defaultTemplateId"><option value="">None</option>{#each data.templates as t (t.id)}<option value={t.id} selected={t.id === d.defaultTemplateId}>{t.name} ({t.kind})</option>{/each}</select>
						</div>
					</div>
					<p class="hint">Only a starting point: any entry can live in any directory, whatever its kind or template.</p>
				</fieldset>
				<label class="check"><input type="hidden" name="showIndex" value="false" /><input type="checkbox" name="showIndex" checked={d.showIndex} /> List its directories and entries on the landing page</label>
				<div class="actions"><button class="btn primary">Save settings</button></div>
			</form>

			<h3>Where it sits</h3>
			<form method="POST" action="?/move" class="ledger-form inline" use:enhance={keep}>
				<label for="d-parent" class="visually-hidden">Move inside</label>
				<select id="d-parent" name="parentId">
					{#each data.parents as o (o.id)}
						<option value={o.id} selected={o.id === (d.parentId ?? '')} disabled={o.full}>{o.path}{o.full ? ` (already ${data.limit})` : ''}</option>
					{/each}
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
					<span class="hint">Hides it and everything inside from the sidebar, and from members who can’t read GM-only content. Entries keep their addresses and links.</span>
				{/if}
			</form>
			{#if data.empty}
				<form method="POST" action="?/delete" use:enhance class="inline"><button class="btn danger">Delete empty directory</button></form>
			{:else}
				<p class="hint">Only an empty directory can be deleted. Move its entries and directories out, or archive it.</p>
			{/if}
		</section>
		{/if}

		<div class="side">
			{#if data.can.landing}
			<section class="panel" aria-labelledby="land-h">
				<h2 id="land-h">Landing page</h2>
				<p class="hint">Shown above the list of what’s inside. Markdown, with <code>((Entry name))</code> links.</p>
				<form method="POST" action="?/landing" class="ledger-form" use:enhance={keep}>
					<MarkdownEditor id="d-landing" name="landing" bind:value={landing} entries={data.mentionable} {slug} label="Landing page text" />
					<div class="actions"><button class="btn primary">Save landing page</button></div>
				</form>
			</section>
			{/if}

			<section class="panel" aria-labelledby="in-h">
				<h2 id="in-h">Inside</h2>
				{#if data.subdirectories.length}
					<ul class="list">
						{#each data.subdirectories as s (s.id)}<li><Icon name="list" size="sm" /> <a href="{manager}/{s.id}">{s.name}</a>{#if s.archived}<span class="chip">Archived</span>{/if}</li>{/each}
					</ul>
				{/if}
				{#if data.entries.length}
					<ul class="list">
						{#each data.entries as e (e.id)}<li><a href="/c/{slug}/e/{entryKey(e)}">{e.name}</a> <span class="hint">{e.kind}</span>{#if e.gmOnly}<span class="chip gm">GM only</span>{/if}</li>{/each}
					</ul>
				{:else}<p class="hint">No entries here yet.</p>{/if}
			</section>
		</div>
	</div>
</div>

<style>
	.page {
		max-width: 72rem;
	}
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
		margin-bottom: 0.6rem;
	}
	h1 {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}
	h1 .icon {
		display: inline-flex;
		color: var(--dir-color, currentColor);
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		gap: 1.5rem;
		align-items: start;
	}
	.cols.single {
		grid-template-columns: minmax(0, 1fr);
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
	.list {
		list-style: none;
		padding: 0;
		margin: 0 0 0.6rem;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.list li {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.hint {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.ok {
		color: var(--tone-ally);
	}
</style>
