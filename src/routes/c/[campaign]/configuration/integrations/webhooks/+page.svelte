<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { timeAgo } from '#lib/time';

	let { data, form } = $props();
	type Hook = (typeof data.hooks)[number];

	// null = no editor open; 'new' = creating; otherwise the hook id
	let editing = $state<string | null>(null);
	let confirming = $state<string | null>(null);
	let open = $state<string | null>(null);
	let copied = $state(false);

	$effect(() => {
		if (form?.editing) editing = form.editing;
		else if (form?.saved) editing = null;
	});

	const blank = $derived({
		id: '',
		name: '',
		description: '',
		url: '',
		enabled: true,
		events: ['entry.created', 'entry.updated'] as Hook['events'],
		entryKinds: [] as Hook['entryKinds'],
		tags: [] as string[],
		type: 'message' as const,
		template: data.defaultTemplate,
		includePrivate: false
	});
	const host = (u: string) => {
		try {
			return new URL(u).host;
		} catch {
			return u;
		}
	};
	const eventLabel = (id: string) => (id === 'webhook.test' ? 'Test' : (data.events.find((e) => e.id === id)?.label ?? id));
	const pretty = (body: string) => {
		try {
			return JSON.stringify(JSON.parse(body), null, 2);
		} catch {
			return body;
		}
	};
	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			/* clipboard unavailable: the secret is selectable */
		}
	}
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:head><title>Integrations · {data.campaign.name}</title></svelte:head>

{#snippet editor(h: Pick<Hook, 'id' | 'name' | 'description' | 'url' | 'enabled' | 'events' | 'entryKinds' | 'tags' | 'type' | 'template' | 'includePrivate'>)}
	<form method="POST" action="?/save" class="ledger-form editor panel" use:enhance={keep}>
		<input type="hidden" name="id" value={h.id} />
		<div class="row">
			<div class="field">
				<label for="wh-name-{h.id}">Name</label>
				<input id="wh-name-{h.id}" name="name" value={h.name} maxlength="80" required placeholder="Party Discord" />
			</div>
			<div class="field wide">
				<label for="wh-url-{h.id}">Destination URL</label>
				<input id="wh-url-{h.id}" name="url" type="url" value={h.url} required placeholder="https://discord.com/api/webhooks/…" autocomplete="off" />
			</div>
		</div>
		<div class="field">
			<label for="wh-desc-{h.id}">Description <span class="hint">optional</span></label>
			<input id="wh-desc-{h.id}" name="description" value={h.description} maxlength="300" />
		</div>
		<fieldset>
			<legend>Send when</legend>
			<div class="checks">
				{#each data.events as e (e.id)}
					<label class="check"><input type="checkbox" name="events" value={e.id} checked={h.events.includes(e.id as Hook['events'][number])} /> {e.label}</label>
				{/each}
			</div>
		</fieldset>
		<fieldset>
			<legend>Only for <span class="hint">leave empty to include every kind of entry</span></legend>
			<div class="checks">
				{#each data.kinds as k (k.id)}
					<label class="check"><input type="checkbox" name="entryKinds" value={k.id} checked={h.entryKinds.includes(k.id as Hook['entryKinds'][number])} /> {k.label}</label>
				{/each}
			</div>
			<div class="field">
				<label for="wh-tags-{h.id}">With any of these tags <span class="hint">comma separated, optional</span></label>
				<input id="wh-tags-{h.id}" name="tags" value={h.tags.join(', ')} placeholder="harbor, main plot" />
			</div>
		</fieldset>
		<fieldset>
			<legend>Format</legend>
			<label class="check"><input type="radio" name="type" value="message" checked={h.type === 'message'} /> Chat message <span class="hint">works with Discord, Slack and similar</span></label>
			<label class="check"><input type="radio" name="type" value="payload" checked={h.type === 'payload'} /> Structured JSON <span class="hint">for your own scripts and automations</span></label>
			<div class="field">
				<label for="wh-tpl-{h.id}">Message template <span class="hint">{'{name} {action} {who} {type} {campaign} {url} {timestamp}'}</span></label>
				<textarea id="wh-tpl-{h.id}" name="template" rows="3" maxlength="2000">{h.template}</textarea>
			</div>
		</fieldset>
		<label class="check"><input type="checkbox" name="enabled" checked={h.enabled} /> Enabled</label>
		<label class="check private">
			<input type="checkbox" name="includePrivate" checked={h.includePrivate} />
			<span>Include GM-only material <span class="hint">Off by default. Only turn this on for a destination players can't read.</span></span>
		</label>
		{#if form?.error && form?.editing === (h.id || 'new')}<p class="form-error" role="alert">{form.error}</p>{/if}
		<div class="actions">
			<button class="btn primary">{h.id ? 'Save webhook' : 'Create webhook'}</button>
			<button type="button" class="btn ghost" onclick={() => (editing = null)}>Cancel</button>
		</div>
	</form>
{/snippet}

<div class="page">
	<p class="kicker">Campaign Settings</p>
	<div class="head">
		<h1>Integrations</h1>
		{#if editing !== 'new'}<button class="btn primary" onclick={() => (editing = 'new')}><Icon name="plus" size="md" /> New webhook</button>{/if}
	</div>
	<p class="lede">
		Webhooks post to another service, such as a Discord channel, when something changes in this campaign. They're sent from the server over HTTPS, signed with a
		secret, and retried if the destination is down. GM-only entries and properties are left out unless you include them.
	</p>

	{#if form?.secret}
		<div class="panel secret" role="status">
			<p><strong>Signing secret.</strong> Copy it now; it won't be shown again. Each request carries <code>X-Ledger-Signature: sha256=…</code>, an HMAC of <code>{'{timestamp}.{body}'}</code>.</p>
			<div class="secret-row">
				<code class="value">{form.secret}</code>
				<button type="button" class="btn small" onclick={() => copy(form!.secret!)}>{copied ? 'Copied' : 'Copy'}</button>
			</div>
		</div>
	{/if}
	{#if form?.error && !form?.editing}<p class="form-error" role="alert">{form.error}</p>{/if}

	{#if editing === 'new'}{@render editor(blank)}{/if}

	<section aria-labelledby="hooks-h">
		<h2 id="hooks-h">Webhooks</h2>
		{#if !data.hooks.length && editing !== 'new'}<p class="empty">No webhooks yet.</p>{/if}
		<ul class="hooks">
			{#each data.hooks as h (h.id)}
				<li>
					{#if editing === h.id}
						{@render editor(h)}
					{:else}
						<div class="panel hook" class:off={!h.enabled}>
							<div class="hook-head">
								<div>
									<h3>{h.name}</h3>
									<p class="url">{host(h.url)}</p>
								</div>
								<div class="chips">
									<span class="chip" class:accent={h.enabled}>{h.enabled ? 'Enabled' : 'Paused'}</span>
									<span class="chip">{h.type === 'message' ? 'Chat message' : 'JSON'}</span>
									{#if h.includePrivate}<span class="chip gm">Includes GM-only</span>{/if}
								</div>
							</div>
							{#if h.description}<p class="desc">{h.description}</p>{/if}
							<p class="meta">
								{h.events.map(eventLabel).join(', ')}{h.entryKinds.length ? ` · ${h.entryKinds.join(', ')}` : ''}{h.tags.length ? ` · tagged ${h.tags.join(', ')}` : ''}
							</p>
							<p class="meta">
								Secret {h.secretHint ?? 'not set'} ·
								{h.lastDeliveryAt ? `last sent ${timeAgo(h.lastDeliveryAt)} (${h.lastStatus})` : 'nothing sent yet'}
							</p>
							{#if form?.tested === h.id}
								<p class={form.testOk ? 'ok' : 'form-error'} role="status">Test {form.testOk ? 'delivered' : 'failed'}: {form.testResult}</p>
							{/if}
							<div class="actions">
								<button type="button" class="btn small" onclick={() => (editing = h.id)}><Icon name="pencil" size="sm" /> Edit</button>
								<form method="POST" action="?/test" use:enhance={keep}><input type="hidden" name="id" value={h.id} /><button class="btn small">Send test</button></form>
								<form method="POST" action="?/toggle" use:enhance={keep}><input type="hidden" name="id" value={h.id} /><button class="btn small">{h.enabled ? 'Pause' : 'Enable'}</button></form>
								<form method="POST" action="?/rotate" use:enhance={keep}><input type="hidden" name="id" value={h.id} /><button class="btn small ghost">New secret</button></form>
								{#if confirming === h.id}
									<form method="POST" action="?/delete" use:enhance={keep}>
										<input type="hidden" name="id" value={h.id} />
										<button class="btn small danger">Yes, delete it</button>
									</form>
									<button type="button" class="btn small ghost" onclick={() => (confirming = null)}>Keep</button>
								{:else}
									<button type="button" class="btn small danger" onclick={() => (confirming = h.id)}><Icon name="trash-2" size="sm" /> Delete</button>
								{/if}
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="deliv-h">
		<h2 id="deliv-h">Recent deliveries</h2>
		{#if data.deliveries.length}
			<ul class="deliveries">
				{#each data.deliveries as d (d.id)}
					{@const last = d.attempts.at(-1)}
					<li class="delivery {d.state}">
						<button type="button" class="drow" aria-expanded={open === d.id} onclick={() => (open = open === d.id ? null : d.id)}>
							<span class="state">{d.state === 'success' ? 'Delivered' : d.state === 'failed' ? 'Failed' : 'Queued'}</span>
							<span class="what"><strong>{eventLabel(d.event)}</strong> · {d.subject}</span>
							<span class="where">{d.hook}</span>
							<span class="when">{timeAgo(d.createdAt)}</span>
						</button>
						{#if open === d.id}
							<div class="detail">
								<p>
									{d.attempts.length} of {data.maxAttempts} attempts{last ? ` · last: ${last.status ? `HTTP ${last.status}` : last.error} in ${last.ms} ms` : ''}
									{#if d.state === 'pending' && d.nextAttemptAt}· next try {timeAgo(d.nextAttemptAt)}{/if}
								</p>
								{#if d.attempts.length > 1}
									<ol class="attempts">
										{#each d.attempts as a}<li>{new Date(a.at).toLocaleString()}: {a.status ? `HTTP ${a.status}` : a.error}</li>{/each}
									</ol>
								{/if}
								<pre>{pretty(d.body)}</pre>
								{#if d.state !== 'success'}
									<form method="POST" action="?/retry" use:enhance={keep}><input type="hidden" name="id" value={d.id} /><button class="btn small">Retry now</button></form>
								{/if}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">Nothing has been sent yet.</p>
		{/if}
	</section>

	<section aria-labelledby="vtt-h">
		<h2 id="vtt-h">Virtual tabletop</h2>
		<p class="panel vtt"><Icon name="plug" size="md" /> <span>The Foundry VTT bridge is a preview with sample data. <a href="/c/{data.campaign.slug}/configuration/integrations/foundry">Open Integrations → Foundry VTT</a></span></p>
	</section>
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
		justify-content: space-between;
	}
	.lede {
		max-width: 46rem;
		color: var(--ink-2);
		margin: 0.5rem 0 1.25rem;
	}
	section {
		margin-top: 2rem;
	}
	h2 {
		font-size: 1.35rem;
		margin: 0 0 0.75rem;
	}
	.editor {
		padding: 1rem 1.1rem;
		margin-bottom: 1rem;
	}
	.field.wide {
		grid-column: span 2;
	}
	@media (max-width: 640px) {
		.field.wide {
			grid-column: auto;
		}
	}
	.checks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 1.1rem;
	}
	.private {
		align-items: flex-start;
	}
	.private .hint {
		display: block;
	}
	.secret {
		padding: 0.9rem 1rem;
		border-color: var(--accent);
		margin-bottom: 1rem;
	}
	.secret p {
		margin: 0 0 0.5rem;
	}
	.secret-row {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.secret .value {
		font-size: 0.95rem;
		padding: 0.35rem 0.5rem;
		background: var(--paper);
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		user-select: all;
		word-break: break-all;
	}
	.hooks,
	.deliveries,
	.attempts {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.hook {
		padding: 1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.hook.off {
		opacity: 0.75;
	}
	.hook-head {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
	}
	h3 {
		margin: 0;
		font-size: 1.15rem;
	}
	.url,
	.meta,
	.desc {
		margin: 0;
	}
	.url,
	.meta {
		font-size: 0.85rem;
		color: var(--ink-3);
		overflow-wrap: anywhere;
	}
	.chips {
		display: flex;
		gap: 0.3rem;
		flex-wrap: wrap;
		align-items: flex-start;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-top: 0.3rem;
	}
	.ok {
		color: var(--accent);
		font-weight: 700;
		margin: 0;
	}
	.deliveries {
		gap: 0;
		border-top: 1px solid var(--rule);
	}
	.delivery {
		border-bottom: 1px solid var(--rule);
	}
	.drow {
		display: grid;
		grid-template-columns: 6rem minmax(0, 1fr) minmax(0, 12rem) 7rem;
		gap: 0.75rem;
		width: 100%;
		padding: 0.55rem 0.25rem;
		border: 0;
		background: transparent;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		align-items: baseline;
	}
	.drow:hover {
		background: var(--accent-soft);
	}
	@media (max-width: 720px) {
		.drow {
			grid-template-columns: 5.5rem minmax(0, 1fr);
		}
		.where,
		.when {
			grid-column: 2;
			font-size: 0.8rem;
		}
	}
	.state {
		font-weight: 700;
		font-size: 0.85rem;
	}
	.success .state {
		color: var(--accent);
	}
	.failed .state {
		color: var(--hidden);
	}
	.pending .state {
		color: var(--ink-3);
	}
	.what,
	.where {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.where,
	.when {
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	.detail {
		padding: 0 0.25rem 0.8rem;
		font-size: 0.9rem;
	}
	.detail p {
		margin: 0 0 0.5rem;
	}
	.attempts {
		gap: 0.15rem;
		margin-bottom: 0.5rem;
		color: var(--ink-3);
	}
	pre {
		white-space: pre-wrap;
		word-break: break-word;
		font-size: 0.8rem;
		background: var(--paper);
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		padding: 0.6rem;
		max-height: 16rem;
		overflow: auto;
	}
	.vtt {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.8rem 1rem;
		margin: 0;
	}
	.empty {
		color: var(--ink-3);
		font-style: italic;
	}
</style>
