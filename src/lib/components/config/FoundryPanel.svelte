<script lang="ts">
	import type { load } from '#lib/server/foundry-config';
	import { enhance } from '$app/forms';
	import Art from '#lib/components/Art.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SyncBadge from '#lib/components/character/SyncBadge.svelte';
	import MockNotice from '#lib/components/character/MockNotice.svelte';
	import { exactTime, timeAgo, timeUntil } from '#lib/time';

	// Campaign Settings → Integrations: Foundry VTT (the connection) and Players
	// (linked characters, sync and invitations). One component and one set
	// of actions (#lib/server/foundry-config) behind both tabs.
	let { data, form, part, slug }: { data: ReturnType<typeof load> & { campaign: { name: string } }; form: any; part: 'foundry' | 'players'; slug: string } = $props();
	let pending = $state<string | null>(null);
	const track = (key: string) => () => {
		pending = key;
		return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: false });
			pending = null;
		};
	};
	const when = (iso: string | null) => (iso ? timeAgo(iso) : '—');
	const counts = $derived(
		data.rows.reduce<Record<string, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {})
	);
</script>

<svelte:head><title>{part === 'foundry' ? 'Foundry VTT' : 'Players'} · Campaign Settings · {data.campaign.name}</title></svelte:head>

<div class="page">
	<MockNotice text={data.mock} />
	<p class="kicker">{data.campaign.name}</p>
	{#if part === 'foundry'}
		<h1>Foundry VTT</h1>
		<p class="intro">Foundry is the source of truth for characters and inventory in Orbit.</p>
		<div class="actions">
			<button class="btn primary" type="button" disabled aria-describedby="foundry-sync-help">
				<Icon name="refresh-cw" size="md" /> Sync now
			</button>
		</div>
		<p id="foundry-sync-help" class="help">Character sync will be available after the Foundry companion module is connected.</p>
	{:else}
		<h1>Players</h1>
		<p class="intro">Which Foundry character belongs to which player, how fresh their sheets are, and the invitations players use to claim a character.</p>
	{/if}

	{#if !data.world}
		<section class="card">
			<h2>Connect a Foundry world</h2>
			{#if part === 'foundry'}
				<p>This campaign isn't connected to Foundry yet. The setup will ask for the world ID, the address players use to reach Foundry, and a token for the Ledger's companion module.</p>
				<button class="btn primary" disabled>Connect world (coming with the integration)</button>
			{:else}
				<p>Players link their characters once this campaign is connected to a Foundry world. Set that up under <a href="/c/{slug}/configuration/integrations/foundry">Integrations → Foundry VTT</a>.</p>
			{/if}
		</section>
	{:else if part === 'foundry'}
		<section class="card" aria-labelledby="conn-h">
			<div class="row-head">
				<h2 id="conn-h">Connection</h2>
				<span class="ok-dot"><Icon name="check" size="sm" /> Module connected, last seen {timeAgo(data.world.lastSeenAt)}</span>
			</div>
			<dl class="facts">
				<div><dt>World</dt><dd>{data.world.worldTitle} <code>{data.world.worldId}</code></dd></div>
				<div><dt>Foundry</dt><dd>Version {data.world.foundryVersion}</dd></div>
				<div><dt>Game system</dt><dd>{data.world.systemTitle} {data.world.systemVersion}</dd></div>
				<div><dt>Companion module</dt><dd>Campaign Ledger Bridge {data.world.moduleVersion}</dd></div>
				<div><dt>Player address</dt><dd>{data.world.publicUrl}</dd></div>
				<div><dt>Module token</dt><dd><code>{data.world.tokenHint}</code></dd></div>
			</dl>
			<div class="actions">
				<form method="POST" action="?/test" use:enhance={track('test')}>
					<button class="btn" disabled={pending === 'test'}><Icon name="link" size="md" /> {pending === 'test' ? 'Testing…' : 'Test connection'}</button>
				</form>
				<button class="btn ghost" disabled title="Not available in the preview">Rotate token</button>
			</div>
			{#if form && 'test' in form && form.test}
				<p class="result good" role="status"><Icon name="check" size="sm" /> {form.test.message}</p>
			{/if}
		</section>
	{:else}
		<section class="card" aria-labelledby="sync-h">
			<div class="row-head">
				<h2 id="sync-h">Linked characters</h2>
				<form method="POST" action="?/sync" use:enhance={track('all')}>
					<button class="btn primary" disabled={pending === 'all'}><Icon name="refresh-cw" size="md" /> {pending === 'all' ? 'Queuing…' : 'Sync all now'}</button>
				</form>
			</div>
			{#if data.scheduler}
				<p class="sched">
					Automatic sync every {data.scheduler.intervalMinutes} minutes, also when nobody has the Ledger open.
					Last run <span title={exactTime(data.scheduler.lastRunAt)}>{timeAgo(data.scheduler.lastRunAt)}</span>
					({counts.ok ?? 0} up to date{#if counts.offline}, {counts.offline} offline{/if}{#if counts.missing}, {counts.missing} not found{/if}).
					Next run {timeUntil(data.scheduler.nextRunAt)}.
				</p>
			{/if}
			{#if form && 'synced' in form && form.synced}
				<p class="result good" role="status"><Icon name="check" size="sm" /> {form.synced.message}</p>
			{/if}

			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th scope="col">Player</th>
							<th scope="col">Character</th>
							<th scope="col">Status</th>
							<th scope="col">Last success</th>
							<th scope="col">Last attempt</th>
							<th scope="col"><span class="visually-hidden">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.rows as r (r.userId)}
							<tr>
								<th scope="row">{r.player}</th>
								<td>
									{#if r.character}
										<span class="char">
											<Art art={r.art} crop="face" class="mini" fallback={r.character} />
											<span>{r.character}<br /><code class="id">{r.actorId}</code></span>
										</span>
									{:else}
										<span class="muted">Not linked</span>
									{/if}
								</td>
								<td>
									<SyncBadge status={r.status} />
									{#if r.detail}<p class="detail">{r.detail}</p>{/if}
								</td>
								<td title={r.lastSuccessAt ? exactTime(r.lastSuccessAt) : undefined}>{when(r.lastSuccessAt)}</td>
								<td title={r.lastAttemptAt ? exactTime(r.lastAttemptAt) : undefined}>
									{when(r.lastAttemptAt)}
									{#if r.status === 'offline' && r.nextAttemptAt}<br /><span class="muted">retry {timeUntil(r.nextAttemptAt)}</span>{/if}
								</td>
								<td>
									{#if r.actorId}
										<form method="POST" action="?/sync" use:enhance={track(r.userId)}>
											<input type="hidden" name="user" value={r.userId} />
											<button class="btn ghost small" disabled={pending === r.userId} aria-label="Sync {r.character} now">
												<Icon name="refresh-cw" size="sm" /> {pending === r.userId ? 'Queuing…' : 'Sync now'}
											</button>
										</form>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<p class="note">"Not found" means Foundry no longer has the actor or the Ledger can't see it. The Ledger never treats a failed connection as a character's death, and keeps showing the last good data with its time.</p>
		</section>

		<section class="card" aria-labelledby="inv-h">
			<h2 id="inv-h">Invitations</h2>
			<p class="help">An invitation is how a player proves a character is theirs. It's single-use, expires after 7 days, and only works for this campaign and the Actor ID you enter.</p>
			<form method="POST" action="?/invite" class="invite" use:enhance={track('invite')}>
				<label>
					<span>Actor ID</span>
					<input name="actorId" class="mono" value={form && 'actorId' in form ? form.actorId : ''} placeholder="16 letters and numbers" autocomplete="off" />
				</label>
				<label>
					<span>Note (optional)</span>
					<input name="note" value={form && 'note' in form ? form.note : ''} placeholder="e.g. Hester Quill (Lee)" />
				</label>
				<button class="btn primary" disabled={pending === 'invite'}>Create invitation</button>
			</form>
			{#if form && 'inviteError' in form && form.inviteError}<p class="result bad" role="alert">{form.inviteError}</p>{/if}
			{#if form && 'invited' in form && form.invited}
				<div class="code" role="status">
					<p>Send this code to the player. It's shown only once.</p>
					<p class="big"><code>{form.invited.code}</code></p>
					<p class="muted">For actor <code>{form.invited.actorId}</code>{form.invited.note ? `, ${form.invited.note}` : ''}. Expires in 7 days.</p>
				</div>
			{/if}
			<ul class="inv-list">
				{#each data.invitations as i (i.id)}
					<li>
						<code>{i.hint}</code>
						<span>{i.note} · <code class="id">{i.actorId}</code></span>
						<span class="muted">created {timeAgo(i.createdAt)}{#if i.expiresAt}, expires {timeUntil(i.expiresAt)}{/if}</span>
						{#if i.state === 'open'}
							<form method="POST" action="?/revoke" use:enhance={track(i.id)}><button class="btn ghost small">Revoke</button></form>
						{:else}
							<span class="chip">Used</span>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	.page {
		max-width: 64rem;
		display: flex;
		flex-direction: column;
		gap: 1.1rem;
	}
	h1 {
		font-size: clamp(1.9rem, 3.5vw, 2.5rem);
	}
	.intro,
	.help,
	.note,
	.sched {
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	.card {
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: 10px;
		padding: 1rem 1.1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	h2 {
		font-size: 1.2rem;
	}
	.row-head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		align-items: center;
		justify-content: space-between;
	}
	.ok-dot {
		display: inline-flex;
		gap: 0.3rem;
		align-items: center;
		font-size: 0.8125rem;
		font-weight: 700;
		color: color-mix(in srgb, var(--tone-ally) 80%, var(--ink));
	}
	.facts {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: 0.6rem 1.2rem;
	}
	dt {
		font-size: 0.75rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--ink-3);
	}
	dd {
		margin: 0;
	}
	code {
		font-size: 0.85em;
		background: var(--surface-2);
		padding: 0 0.3rem;
		border-radius: 4px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.result {
		display: flex;
		gap: 0.4rem;
		align-items: flex-start;
		padding: 0.55rem 0.75rem;
		border-radius: 6px;
		font-size: 0.9rem;
	}
	.result.good {
		background: color-mix(in srgb, var(--tone-ally) 10%, var(--surface));
	}
	.result.bad {
		background: color-mix(in srgb, var(--hidden) 10%, var(--surface));
	}
	.table-wrap {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.9rem;
	}
	thead th {
		text-align: left;
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--ink-3);
		padding: 0.3rem 0.5rem;
		border-bottom: 1px solid var(--rule-strong);
	}
	tbody th,
	td {
		text-align: left;
		vertical-align: top;
		padding: 0.6rem 0.5rem;
		border-bottom: 1px solid var(--rule);
	}
	.char {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.char :global(.mini) {
		width: 2.2rem;
		height: 2.2rem;
		border-radius: 6px;
		overflow: hidden;
		flex: none;
	}
	.id {
		font-size: 0.75rem;
	}
	.detail {
		font-size: 0.8rem;
		color: var(--ink-3);
		margin-top: 0.25rem;
		max-width: 18rem;
	}
	.muted {
		color: var(--ink-3);
	}
	.small {
		min-height: 2.1rem;
		padding: 0.25rem 0.6rem;
		font-size: 0.875rem;
		white-space: nowrap;
	}
	.invite {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		align-items: flex-end;
	}
	.invite label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-weight: 700;
		font-size: 0.875rem;
		flex: 1 1 12rem;
	}
	.invite input {
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--rule-strong);
		border-radius: 6px;
		background: var(--field);
		font-weight: 400;
	}
	.mono {
		font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
	}
	.code {
		padding: 0.8rem 1rem;
		border-radius: 8px;
		border: 1px dashed var(--rule-strong);
		background: var(--surface-2);
	}
	.big code {
		font-size: 1.4rem;
		letter-spacing: 0.08em;
		background: var(--surface);
	}
	.inv-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.inv-list li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.9rem;
		align-items: center;
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--rule);
		font-size: 0.9rem;
	}
</style>
