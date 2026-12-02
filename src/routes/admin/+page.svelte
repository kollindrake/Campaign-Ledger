<script lang="ts">
	import { enhance } from '$app/forms';
	import WorldShell from '#lib/components/world/WorldShell.svelte';
	let { data, form } = $props();
</script>

<WorldShell title="Manage worlds" admin viewer={data.viewer} viewers={data.viewers}>
	<h1>Manage worlds</h1>
	{#if data.worlds.length}
		<ul class="list">
			{#each data.worlds as w (w.id)}
				<li class="panel">
					<a class="name" href="/admin/worlds/{w.id}">{w.name}</a>
					<span class="meta">{w.pages} pages · {w.campaigns} {w.campaigns === 1 ? 'campaign' : 'campaigns'}</span>
					<a href="/worlds/{w.slug}">Read</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">You don’t run any world yet.</p>
	{/if}

	<section class="panel create" aria-labelledby="new-h">
		<h2 id="new-h">New world</h2>
		<form method="POST" action="?/create" class="ledger-form" use:enhance>
			<div class="field">
				<label for="w-name">Name</label>
				<input id="w-name" name="name" required maxlength="120" />
			</div>
			<div class="field">
				<label for="w-summary">Summary</label>
				<input id="w-summary" name="summary" maxlength="400" />
			</div>
			<div class="field">
				<label for="w-slug">Address</label>
				<input id="w-slug" name="slug" maxlength="60" pattern="[a-z0-9][a-z0-9\-]*" aria-describedby="w-slug-hint" />
				<p class="hint" id="w-slug-hint">/worlds/<em>address</em>. Leave empty to make one from the name. It can’t be changed later.</p>
			</div>
			{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}
			<div class="actions"><button class="btn primary">Create world</button></div>
		</form>
	</section>
</WorldShell>

<style>
	.list {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.list li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.4rem 1rem;
		padding: 0.8rem 1rem;
	}
	.name {
		font-weight: 700;
		font-size: 1.1rem;
		flex: 1;
	}
	.meta {
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	.create {
		margin-top: 2rem;
		padding: 1rem 1.2rem;
		max-width: 36rem;
	}
</style>
