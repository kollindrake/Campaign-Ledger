<script lang="ts">
	import { enhance } from '$app/forms';
	import ActorIdHelp from '#lib/components/character/ActorIdHelp.svelte';
	import MockNotice from '#lib/components/character/MockNotice.svelte';

	let { data, form } = $props();
	const base = $derived(`/c/${data.campaign.slug}`);
	const err = $derived(form && 'error' in form ? form.error : null);
	let busy = $state(false);
</script>

<svelte:head><title>{data.current ? 'Change linked character' : 'Link a character'} · {data.campaign.name}</title></svelte:head>

<div class="page">
	<MockNotice text={data.mock}>
		<span>Try code <code>{data.sample.valid.code}</code> with <code>{data.sample.valid.actorId}</code>; <code>{data.sample.claimedActor}</code> is already claimed; <code>{data.sample.offlineActor}</code> simulates Foundry being offline.</span>
	</MockNotice>

	<p class="kicker"><a href="{base}/character">My Character</a></p>
	<h1>{data.current ? 'Change linked character' : 'Link a character'}</h1>

	{#if data.current}
		<p class="lead">
			For when <strong>{data.current.name}</strong> dies, retires or is replaced. Your account, campaign membership and bookmarks stay as they are.
			{data.current.name} stays linked until the new character is verified in Foundry; then the Ledger switches over in one step and fetches the new sheet.
			Nothing is changed in Foundry.
		</p>
	{:else}
		<p class="lead">Link your Foundry character to see its sheet and inventory in the Ledger. Nothing is changed in Foundry.</p>
	{/if}

	{#if form && 'linked' in form && form.linked}
		<div class="done" role="status">
			<strong>Verified.</strong> Your account is now linked to {form.linked}. Its sheet and inventory will appear on My Character in a few seconds.
			<span class="sample">(Sample result: nothing was saved.)</span>
			<a class="btn" href="{base}/character">Back to My Character</a>
		</div>
	{:else if !data.connected}
		<p class="lead">This campaign isn't connected to a Foundry world yet.</p>
	{:else}
		<form
			method="POST"
			class="card"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update({ reset: false });
					busy = false;
				};
			}}
		>
			<div class="field">
				<label for="code">Invitation code from your GM</label>
				<input id="code" name="code" value={form?.code ?? ''} autocomplete="off" spellcheck="false" aria-invalid={err?.field === 'code'} aria-describedby={err?.field === 'code' ? 'err' : 'code-hint'} />
				<p class="hint" id="code-hint">Single-use, tied to this campaign and one character.</p>
			</div>
			<div class="field">
				<label for="actorId">Foundry Actor ID</label>
				<input id="actorId" name="actorId" value={form?.actorId ?? ''} autocomplete="off" spellcheck="false" placeholder="e.g. Hq3vL8nA0eYt6WbM" aria-invalid={err?.field === 'actorId'} aria-describedby={err?.field === 'actorId' ? 'err' : undefined} />
				<ActorIdHelp />
			</div>
			{#if err}
				<p class="error {err.kind}" id="err" role="alert">{err.message}</p>
			{/if}
			<div class="actions">
				<button class="btn primary" disabled={busy}>{busy ? 'Checking with Foundry…' : data.current ? 'Verify and switch' : 'Verify and link'}</button>
				<a class="btn ghost" href="{base}/character">Cancel</a>
			</div>
		</form>
	{/if}
</div>

<style>
	.page {
		max-width: 40rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.5vw, 2.5rem) * var(--heading-scale, 1));
	}
	.lead {
		color: var(--ink-2);
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.1rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	label {
		font-weight: 700;
	}
	input {
		padding: 0.55rem 0.65rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
	}
	input[aria-invalid='true'] {
		border-color: var(--hidden);
		box-shadow: 0 0 0 1px var(--hidden);
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.error {
		padding: 0.6rem 0.8rem;
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--hidden) 10%, var(--surface));
		color: var(--ink);
		border-left: 4px solid var(--hidden);
	}
	.error.unavailable {
		background: color-mix(in srgb, var(--warn) 12%, var(--surface));
		border-left-color: var(--warn);
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
	.done {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.5rem;
		padding: 1rem;
		border-radius: var(--radius);
		background: color-mix(in srgb, var(--tone-ally) 10%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--tone-ally) 40%, var(--rule));
	}
	.sample {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	code {
		font-size: 0.9em;
	}
</style>
