<script lang="ts">
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { exactTime, timeAgo, timeUntil } from '#lib/time';

	let { data, form } = $props();
	type Row = (typeof data.users)[number];

	// ---- table state: search, filters, sort (all in the browser; the list is small) ----
	let q = $state('');
	let roleFilter = $state('');
	let statusFilter = $state('');
	type SortKey = 'username' | 'name' | 'role' | 'status' | 'mfaRequiredLabel' | 'mfaStatus' | 'lastLoginAt';
	let sortKey = $state<SortKey>('username');
	let sortDir = $state<1 | -1>(1);

	const roleLabel = (id: string) => data.roles.find((r) => r.id === id)?.label ?? id;
	const roleShort = (id: string) => data.roles.find((r) => r.id === id)?.short ?? id;
	// 2FA Status: Enabled, Pending Enrollment (required, not set up yet) or Disabled
	const mfaStatus = (u: { mfa: boolean; mfaRequired: string | null }) => (u.mfa ? 'Enabled' : u.mfaRequired ? 'Pending Enrollment' : 'Disabled');
	const REQUIRED_WHY: Record<string, string> = { owner: 'Always (Campaign Owner)', role: 'Yes (by role)', account: 'Yes' };
	const users = $derived(data.users.map((u) => ({ ...u, mfaStatus: mfaStatus(u), mfaRequiredLabel: u.mfaRequired ? REQUIRED_WHY[u.mfaRequired] : 'No' })));
	const statusLabel = (id: string) => data.statuses.find((s) => s.id === id)?.label ?? id;

	const rows = $derived.by(() => {
		const needle = q.trim().toLowerCase();
		const list = users.filter(
			(u) =>
				(!roleFilter || u.role === roleFilter) &&
				(!statusFilter || u.status === statusFilter) &&
				(!needle || [u.username, u.name, u.email].some((v) => v.toLowerCase().includes(needle)))
		);
		const val = (u: (typeof users)[number]): string => {
			const v = u[sortKey];
			if (sortKey === 'role') return roleLabel(u.role);
			if (sortKey === 'status') return statusLabel(u.status);
			return v == null ? '' : String(v).toLowerCase();
		};
		return list.sort((a, b) => {
			const x = val(a);
			const y = val(b);
			// never-signed-in and unknown dates sort last either way
			if (!x !== !y) return x ? -1 : 1;
			return x < y ? -sortDir : x > y ? sortDir : 0;
		});
	});

	function sortBy(k: SortKey) {
		if (sortKey === k) sortDir = sortDir === 1 ? -1 : 1;
		else {
			sortKey = k;
			sortDir = k === 'lastLoginAt' ? -1 : 1;
		}
	}
	const ariaSort = (k: SortKey) => (sortKey === k ? (sortDir === 1 ? 'ascending' : 'descending') : 'none');

	// ---- open panels ----
	let creating = $state(false);
	let managing = $state<string | null>(null);
	let confirmDelete = $state<string | null>(null);
	let copied = $state(false);

	$effect(() => {
		if (form && 'form' in form && form.form === 'create') creating = true;
		else if (form && 'form' in form && form.form === 'update') managing = form.id ?? managing;
		if (form && 'deleting' in form && form.deleting) confirmDelete = form.deleting;
	});

	const errors = $derived<Record<string, string>>(form && 'errors' in form ? ((form.errors as Record<string, string>) ?? {}) : {});
	const createValues = $derived(form && 'form' in form && form.form === 'create' ? form.values : null);

	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 1600);
		} catch {
			/* clipboard unavailable: the link is selectable */
		}
	}
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	const closeAfter = () => async ({ update, result }: { update: (o?: { reset?: boolean }) => Promise<void>; result: { type: string } }) => {
		await update({ reset: false });
		if (result.type === 'success') {
			managing = null;
			confirmDelete = null;
		}
	};
	const afterCreate = () => async ({ update, result }: { update: (o?: { reset?: boolean }) => Promise<void>; result: { type: string } }) => {
		await update({ reset: false });
		if (result.type === 'success') creating = false;
	};
	const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
</script>

<svelte:head><title>Accounts · Campaign Settings · {data.campaignName}</title></svelte:head>

{#snippet expirySelect(id: string, def: number = data.expiry.default)}
	<label class="inline" for={id}>Link valid for</label>
	<select {id} name="hours">
		{#each data.expiry.choices as c (c.hours)}<option value={c.hours} selected={c.hours === def}>{c.label}</option>{/each}
	</select>
{/snippet}

<div class="page">
	<p class="kicker">User Management</p>
	<div class="head">
		<h1>Accounts</h1>
		{#if !creating}<button class="btn primary" onclick={() => (creating = true)}><Icon name="plus" size="md" /> New account</button>{/if}
	</div>
	<p class="lede">
		Accounts for everyone at this table. You create an account and send its invitation link; they choose their own password. The <strong>Campaign Owner</strong> (one per
		ledger, made at setup) controls everything and can't be suspended or removed. <strong>Game Masters</strong> run campaigns, settings and the accounts below them. <strong>Assistant Game Masters</strong> write and organise campaign content, GM-only material included, but can't change settings or
		accounts. <strong>Players</strong> see what's shared with players.
	</p>

	{#if form && 'link' in form && form.link}
		<div class="panel link" role="status">
			<p><strong>{form.message}</strong></p>
			<div class="link-row">
				<input class="value" readonly value={form.link.url} aria-label="{form.link.purpose === 'reset' ? 'Password reset' : 'Invitation'} link for {form.link.name}" onfocus={(e) => e.currentTarget.select()} />
				<button type="button" class="btn small primary" onclick={() => copy(form!.link!.url)}>{copied ? 'Copied' : 'Copy link'}</button>
			</div>
			<p class="hint">Works once, expires {timeUntil(form.link.expiresAt)} ({exactTime(form.link.expiresAt)}). It won't be shown again: regenerate it if it gets lost.</p>
		</div>
	{:else if form && 'message' in form && form.message}
		<p class="panel ok" role="status">{form.message}</p>
	{/if}
	{#if form && 'error' in form && form.error}<p class="form-error" role="alert">{form.error}</p>{/if}

	{#if creating}
		<form method="POST" action="?/create" class="ledger-form panel editor" use:enhance={afterCreate}>
			<h2 class="sub">New account</h2>
			<div class="row">
				<div class="field">
					<label for="new-username">Username</label>
					<input id="new-username" name="username" value={createValues?.username ?? ''} required maxlength="32" autocomplete="off" autocapitalize="none" spellcheck="false" aria-invalid={!!errors.username} />
					{#if errors.username}<p class="form-error small">{errors.username}</p>{/if}
				</div>
				<div class="field">
					<label for="new-name">Display name</label>
					<input id="new-name" name="name" value={createValues?.name ?? ''} required maxlength="80" autocomplete="off" aria-invalid={!!errors.name} />
					{#if errors.name}<p class="form-error small">{errors.name}</p>{/if}
				</div>
			</div>
			<div class="row">
				<div class="field">
					<label for="new-email">Email address</label>
					<input id="new-email" name="email" type="email" value={createValues?.email ?? ''} required maxlength="254" autocomplete="off" aria-invalid={!!errors.email} />
					{#if errors.email}<p class="form-error small">{errors.email}</p>{/if}
				</div>
				<div class="field">
					<label for="new-role">Role</label>
					<select id="new-role" name="role">
						{#each data.roles.filter((x) => data.grantable.includes(x.id)) as r (r.id)}<option value={r.id} selected={(createValues?.role ?? 'player') === r.id}>{r.label}</option>{/each}
					</select>
				</div>
			</div>
			<p class="hint">No password here: the account stays <strong>Pending</strong> until the player opens their invitation link and chooses one.</p>
			<div class="actions">
				{@render expirySelect('new-hours')}
				<button class="btn primary">Create and get invitation link</button>
				<button type="button" class="btn ghost" onclick={() => (creating = false)}>Cancel</button>
			</div>
		</form>
	{/if}

	<section aria-labelledby="users-h">
		<h2 id="users-h">Accounts <span class="count">{data.users.length}</span></h2>
		<div class="filters" role="search">
			<div class="search">
				<Icon name="search" size="sm" />
				<input type="search" bind:value={q} placeholder="Search username, name or email" aria-label="Search accounts" />
			</div>
			<label class="inline">Role
				<select bind:value={roleFilter}>
					<option value="">All</option>
					{#each data.roles as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
				</select>
			</label>
			<label class="inline">Status
				<select bind:value={statusFilter}>
					<option value="">All</option>
					{#each data.statuses as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
				</select>
			</label>
		</div>

		{#if !rows.length}
			<p class="empty">{data.users.length ? 'No accounts match.' : 'No accounts yet.'}</p>
		{:else}
			<table class="users">
				<thead>
					<tr>
						{#each [['username', 'Username'], ['name', 'Display Name'], ['role', 'Role'], ['status', 'Account Status'], ['mfaRequiredLabel', '2FA Required'], ['mfaStatus', '2FA Status'], ['lastLoginAt', 'Last Login']] as [k, label] (k)}
							<th scope="col" aria-sort={ariaSort(k as SortKey)}>
								<button type="button" class="sort" onclick={() => sortBy(k as SortKey)}>
									{label}{#if sortKey === k}<span class="dir" aria-hidden="true">{sortDir === 1 ? '▲' : '▼'}</span>{/if}
								</button>
							</th>
						{/each}
						<th scope="col">Actions</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as u (u.id)}
						<tr class:open={managing === u.id} class:disabled={u.status === 'disabled' || u.status === 'suspended'}>
							<td data-label="Username"><span class="user-cell"><UserAvatar user={u.avatar} size={30} decorative /><strong>{u.username}</strong>{#if u.self}<span class="chip">You</span>{/if}</span></td>
							<td data-label="Display Name">{u.name}</td>
							<td data-label="Role"><span class="chip role-{u.role}" class:accent={u.role === 'game_master' || u.role === 'campaign_owner'} title={roleLabel(u.role)}>{roleShort(u.role)}</span></td>
							<td data-label="Account Status">
								<span class="status {u.status}">{statusLabel(u.status)}</span>
								{#if u.invite}<span class="sub-note">{u.invite.purpose === 'reset' ? 'reset link' : 'invited'}, expires {timeUntil(u.invite.expiresAt)}</span>
								{:else if u.status === 'pending'}<span class="sub-note">no open invitation</span>{/if}
							</td>
							<td data-label="2FA Required">{u.mfaRequiredLabel}</td>
							<td data-label="2FA Status"><span class="mfa {u.mfaStatus === 'Enabled' ? 'on' : u.mfaStatus === 'Disabled' ? 'off' : 'pending'}">{u.mfaStatus}</span></td>
							<td data-label="Last Login">{#if u.lastLoginAt}<time datetime={u.lastLoginAt} title={exactTime(u.lastLoginAt)}>{timeAgo(u.lastLoginAt)}</time>{:else}Never{/if}</td>
							<td data-label="Actions">
								<button type="button" class="btn small" disabled={!u.manageable && !u.self} title={u.self ? 'Your own account: change it from Your account' : !u.manageable ? 'Only the Campaign Owner can manage this account' : undefined} aria-expanded={managing === u.id} aria-controls="manage-{u.id}" onclick={() => { managing = managing === u.id ? null : u.id; confirmDelete = null; }}>
									<Icon name="pencil" size="sm" /> {managing === u.id ? 'Close' : u.manageable ? 'Manage' : 'View'}
								</button>
							</td>
						</tr>
						{#if managing === u.id}
							{@const fe = form && 'form' in form && form.form === 'update' && form.id === u.id ? errors : {}}
							{@const fv = form && 'form' in form && form.form === 'update' && form.id === u.id ? form.values : null}
							<tr class="manage-row">
								<td colspan="8" id="manage-{u.id}">
									{#if !u.manageable}
										<p class="hint">This is your own account{u.email ? ` (${u.email})` : ''}. Change your name, password and two-factor sign-in from <a href="/c/{data.campaign.slug}/profile">Your account</a>; nobody can change your role or suspend you here.</p>
									{:else}
									<div class="manage">
										<form method="POST" action="?/update" class="ledger-form" use:enhance={keep}>
											<input type="hidden" name="id" value={u.id} />
											<h3>Account details</h3>
											<div class="row">
												<div class="field">
													<label for="u-{u.id}-username">Username</label>
													<input id="u-{u.id}-username" name="username" value={fv?.username ?? u.username} required maxlength="32" autocomplete="off" autocapitalize="none" spellcheck="false" aria-invalid={!!fe.username} />
													{#if fe.username}<p class="form-error small">{fe.username}</p>{/if}
												</div>
												<div class="field">
													<label for="u-{u.id}-name">Display name</label>
													<input id="u-{u.id}-name" name="name" value={fv?.name ?? u.name} required maxlength="80" autocomplete="off" aria-invalid={!!fe.name} />
													{#if fe.name}<p class="form-error small">{fe.name}</p>{/if}
												</div>
												<div class="field">
													<label for="u-{u.id}-email">Email address</label>
													<input id="u-{u.id}-email" name="email" type="email" value={fv?.email ?? u.email} required maxlength="254" autocomplete="off" aria-invalid={!!fe.email} />
													{#if fe.email}<p class="form-error small">{fe.email}</p>{/if}
												</div>
												<div class="field">
													<label for="u-{u.id}-role">Role</label>
													<select id="u-{u.id}-role" name="role">
														{#each data.roles.filter((x) => data.grantable.includes(x.id)) as r (r.id)}<option value={r.id} selected={(fv?.role ?? u.role) === r.id}>{r.label}</option>{/each}
													</select>
													{#if fe.role}<p class="form-error small">{fe.role}</p>{/if}
												</div>
											</div>
											<div class="actions"><button class="btn primary small">Save changes</button></div>
										</form>

										<div class="ops">
											<h3>Access</h3>
											{#if u.status === 'pending'}
												<form method="POST" action="?/invite" class="op" use:enhance={keep}>
													<input type="hidden" name="id" value={u.id} />
													{@render expirySelect(`u-${u.id}-hours`)}
													<button class="btn small">{u.invite ? 'Regenerate invitation' : 'Generate invitation'}</button>
												</form>
											{/if}
											{#if u.status === 'active'}
												<form method="POST" action="?/reset" class="op" use:enhance={keep}>
													<input type="hidden" name="id" value={u.id} />
													{@render expirySelect(`u-${u.id}-rhours`, data.expiry.resetDefault)}
													<button class="btn small">{u.invite ? 'New password reset link' : 'Reset password'}</button>
												</form>
											{/if}
											<form method="POST" action="?/requireMfa" class="op" use:enhance={keep}>
												<input type="hidden" name="id" value={u.id} />
												<label class="inline check"><input type="checkbox" name="required" checked={u.mfaSwitch} onchange={(e) => e.currentTarget.form?.requestSubmit()} /> Require two-factor authentication</label>
												<noscript><button class="btn small">Save</button></noscript>
												{#if u.mfaRequired === 'role'}<span class="hint">Their role requires it anyway (Security settings).</span>{/if}
											</form>
											{#if u.mfa}
												<form method="POST" action="?/resetMfa" class="op" use:enhance={keep}>
													<input type="hidden" name="id" value={u.id} />
													{#if data.needPassword}
														<label class="inline" for="u-{u.id}-gmpw">Your password</label>
														<input id="u-{u.id}-gmpw" name="current" type="password" autocomplete="current-password" required />
													{/if}
													<button class="btn small">Reset 2FA</button>
													<span class="hint">Removes their authenticator and recovery codes{u.mfaRequired ? '; they set it up again at their next sign-in' : ''}.</span>
												</form>
											{/if}
											<div class="op-row">
												{#if u.invite}
													<form method="POST" action="?/revoke" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														<button class="btn small ghost">Revoke {u.invite.purpose === 'reset' ? 'reset link' : 'invitation'}</button>
													</form>
												{/if}
												{#if u.status === 'disabled' || u.status === 'suspended'}
													<form method="POST" action="?/enable" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														<button class="btn small">Reactivate</button>
													</form>
												{:else}
													<form method="POST" action="?/suspend" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														<button class="btn small">Suspend</button>
													</form>
													<form method="POST" action="?/disable" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														<button class="btn small danger">Disable</button>
													</form>
												{/if}
												{#if confirmDelete === u.id}
													<form method="POST" action="?/delete" class="confirm" use:enhance={closeAfter}>
														<input type="hidden" name="id" value={u.id} />
														<label for="u-{u.id}-confirm">Type <strong>{u.username}</strong> to delete this account for good</label>
														<div class="op-row">
															<input id="u-{u.id}-confirm" name="confirm" autocomplete="off" autocapitalize="none" spellcheck="false" required />
															<button class="btn small danger">Delete account</button>
															<button type="button" class="btn small ghost" onclick={() => (confirmDelete = null)}>Keep</button>
														</div>
													</form>
												{:else}
													<button type="button" class="btn small danger" onclick={() => (confirmDelete = u.id)}><Icon name="trash-2" size="sm" /> Delete</button>
												{/if}
											</div>
											<p class="hint">
												{#if u.status === 'pending'}Pending: waiting for the invitation to be used.{:else if u.status === 'active'}Active: can sign in.{:else if u.status === 'suspended'}Suspended: can't sign in until reactivated; every session was ended.{:else}Disabled: can't sign in; every session was ended.{/if}
												{#if u.email}Email: {u.email}.{/if}
											</p>
										</div>
									</div>
									{/if}
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
			</table>
		{/if}
	</section>

</div>

<style>
	.user-cell {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}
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
		margin-bottom: 0.75rem;
	}
	h2 .count {
		font-family: var(--font-ui);
		font-size: 0.9rem;
		color: var(--ink-3);
		font-weight: 700;
	}
	h3,
	.sub {
		font-size: 1.05rem;
		margin-bottom: 0.2rem;
	}
	.panel.link,
	.panel.ok,
	.editor {
		padding: 1rem 1.1rem;
		margin-bottom: 1rem;
	}
	.panel.link {
		border-left: 4px solid var(--accent);
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.panel.ok {
		border-left: 4px solid var(--tone-ally);
	}
	.link-row {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.link-row .value {
		flex: 1 1 18rem;
		min-width: 0;
		font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
		font-size: 0.85rem;
		padding: 0.4rem 0.55rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.form-error.small {
		font-size: 0.8125rem;
	}
	.inline {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 700;
		font-size: 0.875rem;
	}
	select {
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		font-weight: 400;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem 1rem;
		align-items: center;
		margin-bottom: 0.75rem;
	}
	.search {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex: 1 1 16rem;
		padding: 0 0.6rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink-3);
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		padding: 0.45rem 0;
		font: inherit;
		color: var(--ink);
	}
	.search:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.search input:focus {
		outline: none;
	}
	table.users {
		width: 100%;
		border-collapse: collapse;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		font-size: 0.9375rem;
	}
	th,
	td {
		text-align: left;
		padding: 0.55rem 0.7rem;
		border-bottom: 1px solid var(--rule);
		vertical-align: top;
	}
	th {
		font-size: 0.75rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
		white-space: nowrap;
		background: var(--surface-2);
	}
	.sort {
		all: unset;
		cursor: pointer;
		display: inline-flex;
		gap: 0.3rem;
		align-items: center;
	}
	.sort:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.dir {
		font-size: 0.6rem;
	}
	tr.open > td {
		background: var(--surface-2);
	}
	tr.disabled > td:not([data-label='Actions']) {
		color: var(--ink-3);
	}
	.email {
		overflow-wrap: break-word;
	}
	td[data-label='Last Login'] {
		white-space: nowrap;
	}
	td .chip {
		margin-left: 0.35rem;
	}
	td[data-label='Role'] .chip {
		margin-left: 0;
	}
	.status {
		font-weight: 700;
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.status::before {
		content: '';
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		background: var(--tone-neutral);
	}
	.status.active::before {
		background: var(--tone-ally);
	}
	.status.pending::before {
		background: #b7791f;
	}
	.status.disabled::before {
		background: var(--hidden);
	}
	.mfa {
		font-size: 0.85rem;
		white-space: nowrap;
	}
	.mfa.on {
		color: var(--ok, #2a7d4f);
		font-weight: 600;
	}
	.mfa.pending {
		color: var(--warn, #b45309);
		font-weight: 600;
	}
	.mfa.off {
		color: var(--ink-3);
	}
	.check {
		gap: 0.4rem;
		align-items: center;
	}
	.chip.role-assistant_game_master {
		background: color-mix(in srgb, var(--accent) 8%, var(--surface));
		color: var(--accent);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent);
	}
	.sub-note {
		display: block;
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	.manage-row > td {
		background: var(--surface-2);
		padding: 0.25rem 0.9rem 1rem;
	}
	.manage {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
		gap: 1.25rem;
	}
	.ops {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.op,
	.op-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		align-items: center;
	}
	.actions select,
	.op select {
		width: auto;
	}
	.confirm {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.875rem;
	}
	.confirm input {
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		width: 12rem;
	}
	@media (max-width: 860px) {
		.manage {
			grid-template-columns: 1fr;
		}
	}
	/* Phones: each account becomes a card */
	@media (max-width: 720px) {
		table.users,
		table.users tbody,
		table.users tr,
		table.users td {
			display: block;
		}
		table.users {
			border: 0;
			box-shadow: none;
			background: transparent;
		}
		table.users thead {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
		}
		table.users tr:not(.manage-row) {
			background: var(--surface);
			border: 1px solid var(--rule);
			border-radius: var(--radius);
			margin-top: 0.75rem;
			padding: 0.4rem 0;
		}
		table.users td {
			border: 0;
			padding: 0.2rem 0.85rem;
			display: grid;
			grid-template-columns: 6.5rem minmax(0, 1fr);
			gap: 0.5rem;
		}
		table.users td::before {
			content: attr(data-label);
			font-size: 0.75rem;
			font-weight: 700;
			text-transform: uppercase;
			letter-spacing: 0.05em;
			color: var(--ink-3);
			padding-top: 0.15rem;
		}
		table.users .manage-row > td {
			display: block;
			border: 1px solid var(--rule);
			border-top: 0;
			border-radius: 0 0 var(--radius) var(--radius);
			padding: 0.5rem 0.85rem 1rem;
		}
		table.users .manage-row > td::before {
			content: none;
		}
		table.users tr.open {
			border-radius: var(--radius) var(--radius) 0 0;
		}
	}
</style>
