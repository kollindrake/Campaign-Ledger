<script lang="ts">
	// Members → one member → Permissions: what they can do across the campaign
	// and why, with Allow, Inherit or Deny for each, then every directory with
	// the exceptions set there. The server works out every result shown here
	// (#lib/server/auth/member-access) and checks every change again.
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import type { Permission } from '#lib/permissions';
	import type { MemberAccess } from '#lib/server/auth/member-access';
	import DirectoryAccess from './DirectoryAccess.svelte';
	import PermissionChoice, { type Choice } from './PermissionChoice.svelte';

	let { access, slug }: { access: MemberAccess; slug: string } = $props();

	const editable = $derived(!access.blocked);
	let choice = $state<Partial<Record<Permission, Choice>>>({});
	$effect.pre(() => {
		choice = Object.fromEntries(access.permissions.map((p) => [p.id, p.choice]));
	});
	const dirty = $derived(access.permissions.some((p) => choice[p.id] !== p.choice));
	const set = $derived(access.permissions.some((p) => p.choice !== 'inherit'));
	const groups = $derived([...new Set(access.permissions.map((p) => p.group))]);
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<section class="perms" id="permissions" aria-labelledby="mp-h">
	<h3 id="mp-h">Permissions for {access.name}</h3>
	<p class="from">
		<span>From roles:</span>
		{#each access.roles as r (r.id)}<span class="chip role"><span class="dot" style:background={r.color ?? 'var(--ink-3)'} aria-hidden="true"></span>{r.name}</span>{/each}
	</p>
	{#if access.administrator}<p class="callout">{access.name} has every permission as an administrator, so nothing set here or in a directory holds them back.</p>{/if}
	{#if access.blocked}<p class="callout"><Icon name="lock" size="sm" /> {access.blocked}</p>{/if}

	<div class="cols">
		<form method="POST" action="?/permissions&member={encodeURIComponent(access.id)}" use:enhance={keep} aria-labelledby="mp-all">
			<input type="hidden" name="id" value={access.id} />
			<h4 id="mp-all">Campaign-wide <span class="chip">Every directory</span></h4>
			<p class="hint">Inherit follows their roles. Allow or Deny changes it for {access.name} alone, in every directory that doesn’t have its own setting for them.</p>
			{#each groups as g (g)}
				<p class="kicker">{g}</p>
				<ul class="rows">
					{#each access.permissions.filter((p) => p.group === g) as p (p.id)}
						<li>
							<div class="p-text">
								<strong id="mp-{p.id}" title={p.detail}>{p.label}</strong>
								<span class="result" class:yes={p.allowed}><Icon name={p.allowed ? 'check' : 'x'} size="sm" /> {p.result} <span class="why">— {p.reason}</span></span>
							</div>
							<PermissionChoice id={p.id} bind:value={() => choice[p.id] ?? 'inherit', (v) => (choice[p.id] = v)} labelledby="mp-{p.id}" disabled={!editable || !p.held} title={editable && !p.held ? 'You don’t have this yourself, so you can’t change it' : undefined} />
						</li>
					{/each}
				</ul>
			{/each}
			{#if editable}
				<div class="actions">
					<button class="btn primary small" disabled={!dirty}>Save permissions</button>
					{#if set}<button class="btn ghost small" name="clear" value="1">Set all to Inherit</button>{/if}
					{#if dirty}<span class="hint">Results above are from before this change.</span>{/if}
				</div>
			{/if}
		</form>

		<div>
			<h4>By directory <span class="chip">One directory at a time</span></h4>
			<p class="hint">A setting on a directory wins over the campaign-wide one. A synced directory uses its parent’s settings until you customize it.</p>
			<DirectoryAccess rows={access.directories} {slug} focus="member={access.id}" who={access.name} {editable}>
				{#snippet clear(d)}
					{#if editable}
						<form method="POST" action="?/clearDirectory&member={encodeURIComponent(access.id)}" use:enhance={keep}>
							<input type="hidden" name="id" value={access.id} />
							<input type="hidden" name="directory" value={d.id} />
							<button class="btn ghost small" aria-label="Clear {access.name}’s permissions in {d.name}">Clear</button>
						</form>
					{/if}
				{/snippet}
			</DirectoryAccess>
		</div>
	</div>
</section>

<style>
	.perms {
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--rule-strong);
		scroll-margin-top: 5rem;
	}
	h3 {
		font-size: 1.05rem;
	}
	h4 {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		font-size: 1rem;
		margin: 0 0 0.2rem;
	}
	.from {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		margin: 0.3rem 0 0.8rem;
		font-size: 0.875rem;
	}
	.from .chip {
		margin: 0;
	}
	.dot {
		flex: none;
		width: 0.65rem;
		height: 0.65rem;
		border-radius: 50%;
		border: 1px solid var(--rule-strong);
	}
	.cols {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1.75rem;
		margin-top: 0.8rem;
	}
	.kicker {
		margin: 0.9rem 0 0.2rem;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.rows li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 1rem;
		padding: 0.45rem 0;
		border-top: 1px solid var(--rule);
	}
	.p-text {
		flex: 1 1 12rem;
		min-width: 0;
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.result {
		display: block;
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--ink-3);
	}
	.result :global(svg) {
		display: inline-block;
		vertical-align: -0.15em;
	}
	.result.yes {
		color: var(--tone-ally);
	}
	.why {
		font-weight: 400;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.8rem;
	}
	@media (max-width: 1100px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
