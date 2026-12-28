<script lang="ts" module>
	import { resultFor, type Permission } from '#lib/permissions';

	export interface PermissionTarget {
		type: 'role' | 'member';
		id: string;
		name: string;
		color: string | null;
		administrator: boolean;
		/** what they can do here once everything is counted */
		result: Permission[];
		/** why the viewer can't change it, or null */
		blocked: string | null;
		allow: Permission[];
		deny: Permission[];
		/** has its own row in this directory */
		listed: boolean;
		/** members: why they can or can't, for each permission */
		reasons?: Partial<Record<Permission, string>>;
		/** members: what is set for them across the whole campaign, as labels */
		campaignWide?: { allow: string[]; deny: string[] };
	}
	export interface PermissionPanel {
		synced: boolean;
		parent: { id: string | null; name: string } | null;
		source: { id: string | null; name: string } | null;
		/** directories synced with this one, so a change here changes them too */
		followers: { list: { id: string; name: string }[]; hidden: number };
		private: boolean;
		targets: PermissionTarget[];
		permissions: { id: Permission; label: string; detail: string; held: boolean }[];
		publicEntries: number;
	}
</script>

<script lang="ts">
	// A directory's permissions: Allow, Inherit or Deny for @everyone, a role or
	// a member. The server works out every result shown here
	// (#lib/server/auth/roles) and checks every change again.
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PermissionChoice, { type Choice } from './PermissionChoice.svelte';

	let {
		panel,
		can,
		name,
		manager,
		slug,
		focus = null,
		saved = null,
		error = null
	}: {
		panel: PermissionPanel;
		can: { permit: boolean; privatize: boolean };
		name: string;
		manager: string;
		slug: string;
		/** 'member:id' or 'role:id' to show first */
		focus?: string | null;
		saved?: string | null;
		error?: string | null;
	} = $props();

	const keyOf = (t: { type: string; id: string }) => `${t.type}:${t.id}`;
	const known = (key: string | null): key is string => !!key && panel.targets.some((t) => keyOf(t) === key);
	// picked from the start, so the server draws the same target the browser does
	const first = untrack(() => (known(focus) ? focus : null));
	let selected = $state(first ?? 'role:everyone');
	let extra = $state<string[]>(first ? [first] : []);
	$effect.pre(() => {
		if (!known(focus)) return;
		const key = focus;
		selected = key;
		untrack(() => {
			if (!extra.includes(key)) extra = [...extra, key];
		});
	});
	const listed = $derived(panel.targets.filter((t) => t.listed || extra.includes(keyOf(t))));
	const addable = $derived(panel.targets.filter((t) => !t.listed && !extra.includes(keyOf(t))));
	const target = $derived(listed.find((t) => keyOf(t) === selected) ?? listed[0]!);
	const editable = $derived(can.permit && !panel.synced && !target.blocked);

	const storedChoice = (t: PermissionTarget, p: Permission): Choice => (t.allow.includes(p) ? 'allow' : t.deny.includes(p) ? 'deny' : 'inherit');
	const storedChoices = (): Record<string, Choice> => Object.fromEntries(panel.permissions.map((p) => [p.id, storedChoice(target, p.id)]));
	let choice = $state(untrack(storedChoices));
	$effect.pre(() => {
		choice = storedChoices();
	});
	const dirty = $derived(panel.permissions.some((p) => choice[p.id] !== storedChoice(target, p.id)));
	const noView = $derived(!target.administrator && !target.result.includes('view_directory'));

	function add(e: Event) {
		const el = e.currentTarget as HTMLSelectElement;
		if (!el.value) return;
		extra = [...extra, el.value];
		selected = el.value;
		el.value = '';
	}
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<section class="panel perms" aria-labelledby="perm-h">
	<div class="top">
		<h2 id="perm-h">Permissions</h2>
		{#if can.privatize && !panel.private}
			<form method="POST" action="?/privatize" use:enhance={keep}><button class="btn small" title="Close it to members without a role that reads GM-only content"><Icon name="lock" size="sm" /> Make private</button></form>
		{/if}
	</div>

	{#if error}<p class="callout bad" role="alert">{error}</p>{/if}
	{#if saved}<p class="callout ok" role="status">{saved}</p>{/if}

	{#if panel.parent}
		<div class="sync" class:on={panel.synced}>
			<Icon name={panel.synced ? 'link' : 'sliders-horizontal'} size="md" />
			<p>
				{#if panel.synced}
					<strong>Synced with parent.</strong> It uses the permissions of {#if panel.source?.id}<a href="{manager}/{panel.source.id}">{panel.source.name}</a>{:else}{panel.source?.name ?? panel.parent.name}{/if} and follows them when they change.
				{:else}
					<strong>Customized.</strong> It has permissions of its own. Changes to {#if panel.parent.id}<a href="{manager}/{panel.parent.id}">{panel.parent.name}</a>{:else}{panel.parent.name}{/if} don’t affect it.
				{/if}
			</p>
			{#if can.permit}
				{#if panel.synced}
					<form method="POST" action="?/customize" use:enhance={keep}><button class="btn">Customize</button></form>
				{:else}
					<form method="POST" action="?/resync" use:enhance={keep}><button class="btn">Sync with parent</button></form>
				{/if}
			{/if}
		</div>
	{/if}
	{#if panel.followers.list.length || panel.followers.hidden}
		<p class="callout follow"><Icon name="link" size="sm" /> <span>What you set here also applies in {panel.followers.list.length + panel.followers.hidden === 1 ? 'a directory' : `${panel.followers.list.length + panel.followers.hidden} directories`} synced with it: {#each panel.followers.list as d, i (d.id)}{i ? ', ' : ''}<a href="{manager}/{d.id}">{d.name}</a>{/each}{#if panel.followers.hidden}{panel.followers.list.length ? ' and ' : ''}{panel.followers.hidden} you can’t open{/if}. Customize a synced directory to set it apart.</span></p>
	{/if}
	{#if panel.publicEntries}
		<p class="callout"><Icon name="globe" size="sm" /> {panel.publicEntries} {panel.publicEntries === 1 ? 'entry here is' : 'entries here are'} on the public site. Permissions are for signed-in members; take an entry off the public site from its own page.</p>
	{/if}

	<div class="grid">
		<div class="who">
			<p class="kicker">Roles and members</p>
			<ul>
				{#each listed as t (keyOf(t))}
					<li>
						<button type="button" class="target" aria-pressed={keyOf(t) === keyOf(target)} onclick={() => (selected = keyOf(t))}>
							{#if t.type === 'member'}<Icon name="user" size="sm" />{:else}<span class="dot" style:background={t.color ?? 'var(--ink-3)'} aria-hidden="true"></span>{/if}
							<span class="t-name">{t.name}</span>
							{#if t.allow.length || t.deny.length}<span class="tally" title="{t.allow.length} allowed, {t.deny.length} denied here">{t.allow.length ? `+${t.allow.length}` : ''}{t.allow.length && t.deny.length ? ' ' : ''}{t.deny.length ? `−${t.deny.length}` : ''}</span>{/if}
						</button>
					</li>
				{/each}
			</ul>
			{#if addable.length}
				<label class="visually-hidden" for="perm-add">{can.permit && !panel.synced ? 'Add a role or member' : 'Check a role or member'}</label>
				<select id="perm-add" onchange={add}>
					<option value="">{can.permit && !panel.synced ? 'Add a role or member…' : 'Check a role or member…'}</option>
					{#if addable.some((t) => t.type === 'role')}<optgroup label="Roles">{#each addable.filter((t) => t.type === 'role') as t (keyOf(t))}<option value={keyOf(t)}>{t.name}</option>{/each}</optgroup>{/if}
					{#if addable.some((t) => t.type === 'member')}<optgroup label="Members">{#each addable.filter((t) => t.type === 'member') as t (keyOf(t))}<option value={keyOf(t)}>{t.name}</option>{/each}</optgroup>{/if}
				</select>
			{/if}
		</div>

		<form method="POST" action="?/override" class="what" use:enhance={keep}>
			<input type="hidden" name="type" value={target.type} />
			<input type="hidden" name="id" value={target.id} />
			<p class="t-head"><strong>{target.name}</strong> in {name} <span class="chip">{panel.synced ? `Set on ${panel.source?.name ?? panel.parent?.name}` : 'This directory only'}{!panel.synced && (panel.followers.list.length || panel.followers.hidden) ? ', and those synced with it' : ''}</span></p>
			{#if target.administrator}<p class="callout">{target.type === 'role' ? 'This role has' : `${target.name} has`} Administrator, so nothing set here holds {target.type === 'role' ? 'its members' : 'them'} back.</p>
			{:else if target.blocked}<p class="callout"><Icon name="lock" size="sm" /> {target.blocked}</p>
			{:else if noView}<p class="callout"><Icon name="eye-off" size="sm" /> {target.type === 'role' ? 'With only this role, members' : target.name} can’t see this directory, so nothing else below applies.</p>{/if}
			{#if target.type === 'member' && !target.administrator && can.permit}
				<p class="hint wide">
					{#if target.campaignWide?.allow.length || target.campaignWide?.deny.length}
						Campaign-wide, {target.name} is {[target.campaignWide.allow.length ? `allowed ${target.campaignWide.allow.join(', ')}` : '', target.campaignWide.deny.length ? `denied ${target.campaignWide.deny.join(', ')}` : ''].filter(Boolean).join(' and ')}. An Allow or Deny here wins over that.
					{:else}
						Nothing is set for {target.name} campaign-wide.
					{/if}
					<a href="/c/{slug}/configuration/users/accounts?member={target.id}#permissions">Campaign-wide permissions</a>
				</p>
			{/if}
			<ul class="rows">
				{#each panel.permissions as p (p.id)}
					{@const on = target.result.includes(p.id)}
					{@const off = !editable || !p.held}
					<li>
						<div class="p-text">
							<strong id="perm-{p.id}">{p.label}</strong>
							<span class="hint">{p.detail}</span>
							<span class="result" class:yes={on}><Icon name={on ? 'check' : 'x'} size="sm" /> {resultFor(p.id, on)}{#if target.reasons?.[p.id]}{' '}<span class="why">— {target.reasons[p.id]}</span>{/if}{#if dirty}{' '}<span class="why">(before this change)</span>{/if}</span>
						</div>
						<PermissionChoice id={p.id} bind:value={choice[p.id]!} labelledby="perm-{p.id}" disabled={off} title={editable && !p.held ? 'You don’t have this here yourself, so you can’t change it' : undefined} />
					</li>
				{/each}
			</ul>
			{#if editable}
				<div class="actions">
					<button class="btn primary" disabled={!dirty}>Save permissions</button>
					{#if target.allow.length || target.deny.length}<button class="btn ghost" name="clear" value="1">Set all to Inherit</button>{/if}
				</div>
			{:else if can.permit && panel.synced}
				<p class="hint">Customize this directory to change its permissions apart from its parent’s.</p>
			{/if}
		</form>
	</div>
	<details>
		<summary>How these add up</summary>
		<ol>
			<li>Everything a member’s roles and @everyone give them across the ledger (<a href="/c/{slug}/configuration/users/roles">Roles</a>).</li>
			<li>What @everyone is denied here, then allowed here.</li>
			<li>What their roles are denied here, then allowed here: one role’s Allow beats another’s Deny, whichever ranks higher.</li>
			<li>What they are denied or allowed by name across the campaign (<a href="/c/{slug}/configuration/users/accounts">Members</a>).</li>
			<li>What they are denied or allowed here by name. This is the most specific setting, so it wins.</li>
			<li>Without View Directory, nothing else here is available.</li>
		</ol>
		<p class="hint">Administrators and the Master User skip all of it.</p>
	</details>
</section>

<style>
	.perms {
		padding: 1rem 1.2rem;
		margin-bottom: 1.5rem;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		margin-bottom: 0.7rem;
	}
	h2 {
		font-size: 1.2rem;
	}
	.sync {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 0.8rem;
		padding: 0.6rem 0.8rem;
		margin-bottom: 0.8rem;
		border: 1px solid var(--rule);
		border-left: 3px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.sync.on {
		border-left-color: var(--tone-ally);
	}
	.sync p {
		flex: 1 1 18rem;
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(12rem, 16rem) minmax(0, 1fr);
		gap: 1.25rem;
		margin-top: 1rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.who ul {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		margin: 0.4rem 0 0.6rem;
	}
	.target {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.45rem 0.6rem;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.target:hover {
		background: var(--surface-2);
	}
	.target[aria-pressed='true'] {
		background: var(--surface-3);
		border-color: var(--rule-strong);
		font-weight: 700;
	}
	.t-name {
		flex: 1;
		overflow-wrap: anywhere;
	}
	.tally {
		font-size: 0.8125rem;
		color: var(--ink-3);
		font-variant-numeric: tabular-nums;
	}
	.dot {
		flex: none;
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 50%;
		border: 1px solid var(--rule-strong);
	}
	select {
		width: 100%;
		padding: 0.45rem 0.5rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink);
	}
	.what {
		min-width: 0;
	}
	.t-head {
		margin-bottom: 0.4rem;
	}
	.rows li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding: 0.55rem 0;
		border-top: 1px solid var(--rule);
	}
	.p-text {
		flex: 1 1 16rem;
		min-width: 0;
	}
	.p-text .hint {
		display: block;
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
	.result .why {
		margin-left: 0.25em;
		font-weight: 400;
	}
	.follow {
		margin-top: 0.6rem;
	}
	.wide {
		margin: 0.2rem 0 0.6rem;
	}
	.result :global(svg) {
		display: inline-block;
		vertical-align: -0.15em;
	}
	.result.yes {
		color: var(--tone-ally);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.8rem;
	}
	details {
		margin-top: 1rem;
		font-size: 0.9rem;
	}
	summary {
		cursor: pointer;
		font-weight: 700;
	}
	details ol {
		margin: 0.4rem 0;
		padding-left: 1.3rem;
	}
	@media (max-width: 760px) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
