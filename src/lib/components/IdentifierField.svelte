<script lang="ts">
	import { page } from '$app/state';
	import { suggestIdentifier } from '#lib/identifier';

	// The entry's unique identifier, in the entry editor. A new entry follows
	// its name ("The Red Olive Grove" -> red_olive_grove, made unique by the
	// server) until the GM types their own. An existing entry keeps its
	// identifier unless changed here; the old address then redirects. A
	// duplicate is reported as you type and blocks the form; the server checks
	// again when it saves.
	let {
		name,
		value,
		creating,
		selfId = null
	}: {
		/** the entry's display name as it is being typed */
		name: string;
		/** the stored identifier ('' for a new entry) */
		value: string;
		creating: boolean;
		selfId?: string | null;
	} = $props();

	const initial = () => value;
	const startsCustom = () => !creating;
	let ident = $state(initial());
	// a new entry follows its name until the GM edits the identifier
	let custom = $state(startsCustom());
	let message = $state<string | null>(null);
	let checking = $state(false);
	let input = $state<HTMLInputElement>();

	const base = $derived(`/c/${page.params.campaign}`);

	async function check(q: URLSearchParams): Promise<{ identifier: string; taken: boolean; message: string | null } | null> {
		if (selfId) q.set('except', selfId);
		try {
			const r = await fetch(`${base}/identifier.json?${q}`);
			return r.ok ? await r.json() : null;
		} catch {
			return null;
		}
	}

	// following the name: ask for the free identifier a moment after typing stops
	$effect(() => {
		if (custom) return;
		const n = name;
		if (!n.trim()) {
			ident = '';
			return;
		}
		ident = suggestIdentifier(n);
		const t = setTimeout(async () => {
			const r = await check(new URLSearchParams({ name: n }));
			if (r && !custom && name === n) ident = r.identifier;
		}, 250);
		return () => clearTimeout(t);
	});

	// typed by the GM: tidy and check for duplicates
	$effect(() => {
		if (!custom) {
			message = null;
			return;
		}
		const v = ident;
		if (!v.trim() || v === initial()) {
			message = null;
			return;
		}
		checking = true;
		const t = setTimeout(async () => {
			const r = await check(new URLSearchParams({ i: v }));
			if (ident !== v) return;
			checking = false;
			message = r?.message ?? null;
		}, 250);
		return () => clearTimeout(t);
	});

	// a duplicate stops the form from being sent
	$effect(() => {
		input?.setCustomValidity(message ?? '');
	});

	const shown = $derived(ident.trim() || suggestIdentifier(name || ''));
</script>

<div class="field identifier">
	<label for="ef-identifier">Unique identifier <span class="hint">the entry’s address; letters, numbers and underscores</span></label>
	<div class="row">
		<input
			bind:this={input}
			id="ef-identifier"
			name="identifier"
			bind:value={ident}
			oninput={() => (custom = true)}
			onblur={() => (ident = ident.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, ''))}
			maxlength="80"
			autocomplete="off"
			spellcheck="false"
			aria-describedby="ef-identifier-hint"
			aria-invalid={message ? 'true' : undefined}
		/>
		{#if creating && custom}
			<button type="button" class="linkish" onclick={() => (custom = false)}>Use suggestion</button>
		{/if}
	</div>
	{#if message}
		<p class="error" role="alert">{message}</p>
	{/if}
	<p class="hint" id="ef-identifier-hint">
		<code>{base}/e/{shown}</code>
		{#if !creating && ident !== initial()}· The old address <code>{initial()}</code> will keep working.{:else if creating && !custom}· Suggested from the name.{/if}
		{#if checking && custom}<span class="visually-hidden">Checking…</span>{/if}
	</p>
</div>

<style>
	.row {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.row input {
		flex: 1;
		min-width: 0;
		font-family: var(--font-mono, ui-monospace, monospace);
	}
	.error {
		margin: 0.3rem 0 0;
		color: var(--danger, #b3261e);
		font-weight: 600;
	}
	.hint code {
		word-break: break-all;
	}
</style>
