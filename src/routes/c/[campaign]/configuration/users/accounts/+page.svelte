<script lang="ts">
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import MemberPermissions from '#lib/components/config/MemberPermissions.svelte';
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { exactTime, timeAgo, timeUntil } from '#lib/time';

	let { data, form } = $props();
	type Row = (typeof data.users)[number];

	// ---- table state: search, filters, sort (all in the browser; the list is small) ----
	let q = $state('');
	let roleFilter = $state('');
	let statusFilter = $state('');
	type SortKey = 'name' | 'type' | 'status' | 'mfaRequiredLabel' | 'mfaStatus' | 'lastLoginAt';
	let sortKey = $state<SortKey>('name');
	let sortDir = $state<1 | -1>(1);

	let typeFilter = $state('');
	const roleOf = (id: string) => data.roles.find((r) => r.id === id);
	const typeLabel = (id: string) => data.types.find((t) => t.id === id)?.label ?? id;
	// 2FA Status: Enabled, Pending Enrollment (required, not set up yet) or Disabled
	const mfaStatus = (u: { mfa: boolean; mfaRequired: string | null }) => (u.mfa ? 'Enabled' : u.mfaRequired ? 'Pending Enrollment' : 'Disabled');
	const REQUIRED_WHY: Record<string, string> = { master: 'Always (Master User)', type: 'Yes (by account type)', role: 'Yes (by role)', account: 'Yes' };
	const users = $derived(data.users.map((u) => ({ ...u, mfaStatus: mfaStatus(u), mfaRequiredLabel: u.mfaRequired ? REQUIRED_WHY[u.mfaRequired] : 'No' })));
	const statusLabel = (id: string) => data.statuses.find((s) => s.id === id)?.label ?? id;

	const rows = $derived.by(() => {
		const needle = q.trim().toLowerCase();
		const list = users.filter(
			(u) =>
				(!roleFilter || (roleFilter === 'none' ? !u.roleIds.length : u.roleIds.includes(roleFilter))) &&
				(!typeFilter || u.type === typeFilter) &&
				(!statusFilter || u.status === statusFilter) &&
				(!needle || [u.username, u.name, u.email].some((v) => v.toLowerCase().includes(needle)))
		);
		const val = (u: (typeof users)[number]): string => {
			const v = u[sortKey];
			if (sortKey === 'type') return typeLabel(u.type);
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

	// Members of a role with "list separately" on get a heading of their own,
	// in role order; everyone else follows (just "Members" when there are none).
	const groups = $derived.by(() => {
		const hoisted = data.roles
			.filter((x) => x.hoist)
			.map((x) => ({ id: x.id, name: x.name, color: x.color as string | null, rows: rows.filter((u) => u.hoist === x.id) }));
		const rest = { id: '', name: hoisted.some((g) => g.rows.length) ? 'Everyone else' : 'Members', color: null, rows: rows.filter((u) => !hoisted.some((g) => g.id === u.hoist)) };
		return [...hoisted, rest].filter((g) => g.rows.length);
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
	/** the member whose Permissions section is open; ?member= opens it, and its details load with that address */
	let permitting = $state<string | null>(null);
	$effect.pre(() => {
		if (data.open) managing = data.open;
		if (data.access) permitting = data.access.id;
	});
	/** a form's address becomes the page's: this keeps the open Permissions section open after a save */
	const stay = $derived(data.access ? `&member=${encodeURIComponent(data.access.id)}` : '');
	const address = (id: string | null) => goto(id ? `${page.url.pathname}?member=${encodeURIComponent(id)}` : page.url.pathname, { replace: true, reset: false });
	async function toggle(id: string) {
		confirmDelete = null;
		managing = managing === id ? null : id;
		if (permitting) {
			permitting = null;
			await address(null);
		}
	}
	async function permissions(id: string) {
		permitting = permitting === id ? null : id;
		await address(permitting);
		if (permitting) {
			await tick();
			document.getElementById('permissions')?.scrollIntoView({ block: 'start' });
		}
	}

	let confirmDelete = $state<string | null>(null);
	let copied = $state(false);
	let newType = $state('standard_user');
	/** account types being changed in an open panel, by account */
	let typePick = $state<Record<string, string>>({});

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
	const cols = $derived(data.can.accounts ? 7 : 6);
	const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
</script>

<svelte:head><title>Members · Campaign Settings · {data.campaignName}</title></svelte:head>

{#snippet expirySelect(id: string, def: number = data.expiry.default)}
	<label class="inline" for={id}>Link valid for</label>
	<select {id} name="hours">
		{#each data.expiry.choices as c (c.hours)}<option value={c.hours} selected={c.hours === def}>{c.label}</option>{/each}
	</select>
{/snippet}

{#snippet confirmOperator()}
	<div class="callout bad">
		<p><strong>An Operator User has every permission,</strong> and no directory can shut them out. For anything less, keep a Standard User and give them roles.</p>
		<label class="check"><input type="checkbox" name="confirmOperator" required /> Yes, make this account an Operator User</label>
	</div>
{/snippet}

{#snippet rolePicks(held: string[], key: string)}
	<fieldset class="picks">
		<legend>Roles</legend>
		{#each data.roles as r (r.id)}
			{@const has = held.includes(r.id)}
			<label class="check" title={r.blocked ?? undefined}>
				<input type="checkbox" name="roles" value={r.id} checked={has} disabled={!!r.blocked} id="{key}-{r.id}" />
				<span class="dot" style:background={r.color ?? 'var(--ink-3)'} aria-hidden="true"></span>{r.name}
				{#if r.administrator}<span class="chip accent">Admin</span>{/if}
				{#if r.blocked}<Icon name="lock" size="sm" label={r.blocked} />{/if}
			</label>
			{#if r.blocked && has}<input type="hidden" name="roles" value={r.id} />{/if}
		{:else}
			<p class="hint">No roles yet. Make one under Roles.</p>
		{/each}
	</fieldset>
{/snippet}

{#snippet own(u: Row)}
	{#if u.overrides}
		<div class="own">
			<h3>Permissions</h3>
			<p class="hint">
				{#if u.type !== 'standard_user'}Every permission, as {u.type === 'master_user' ? 'the Master User' : 'an Operator User'}.
				{:else if u.overrides.campaign || u.overrides.directories}Set for {u.self ? 'you' : u.name || u.username} by name: {[u.overrides.campaign ? `${u.overrides.campaign} campaign-wide` : '', u.overrides.directories ? `in ${u.overrides.directories} ${u.overrides.directories === 1 ? 'directory' : 'directories'}` : ''].filter(Boolean).join(', ')}. Everything else follows the roles.
				{:else}Everything follows the roles. Nothing is set for {u.self ? 'you' : u.name || u.username} by name.{/if}
			</p>
			<button type="button" class="btn small" aria-expanded={permitting === u.id} aria-controls="permissions" onclick={() => permissions(u.id)}><Icon name="sliders-horizontal" size="sm" /> {permitting === u.id ? 'Hide permissions' : u.assignable && !u.self ? 'View and edit permissions' : 'View permissions'}</button>
		</div>
	{/if}
{/snippet}

<div class="page">
	<p class="kicker">Accounts & Roles</p>
	<div class="head">
		<h1>Members</h1>
		{#if data.can.accounts && !creating}<button class="btn primary" onclick={() => (creating = true)}><Icon name="plus" size="md" /> New account</button>{/if}
	</div>
	<p class="lede">
		Everyone with an account. The <strong>account type</strong> says how far an account reaches: one <strong>Master User</strong> holds the installation,
		<strong>Operator Users</strong> have every permission, and <strong>Standard Users</strong> can do what their <a href="/c/{data.campaign.slug}/configuration/users/roles">roles</a> allow. You can
		manage members whose highest role is below yours.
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
				{#if data.can.types}
					<div class="field">
						<label for="new-type">Account type</label>
						<select id="new-type" name="type" bind:value={newType}>
							{#each data.types.filter((t) => t.id !== 'master_user') as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
						</select>
					</div>
				{/if}
			</div>
			{#if newType === 'operator_user'}{@render confirmOperator()}{/if}
			{#if errors.type}<p class="form-error small">{errors.type}</p>{/if}
			{#if data.can.roles && data.roles.length}{@render rolePicks((createValues && 'roleIds' in createValues && (createValues.roleIds as string[])) || [], 'new')}{/if}
			{#if errors.roles}<p class="form-error small">{errors.roles}</p>{/if}
			<p class="hint">No password here: the account stays <strong>Pending</strong> until they open their invitation link and choose one.</p>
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
			<label class="inline">Type
				<select bind:value={typeFilter}>
					<option value="">All</option>
					{#each data.types as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
				</select>
			</label>
			<label class="inline">Role
				<select bind:value={roleFilter}>
					<option value="">All</option>
					{#each data.roles as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
					<option value="none">No role</option>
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
						{#each [['name', 'Member'], ['type', 'Account Type'], ['', 'Roles'], ['status', 'Status'], ['mfaStatus', '2FA'], ['lastLoginAt', 'Last Login']].filter(([k]) => data.can.accounts || k !== 'lastLoginAt') as [k, label] (k)}
							<th scope="col" aria-sort={k ? ariaSort(k as SortKey) : undefined}>
								{#if !k}{label}{:else}<button type="button" class="sort" onclick={() => sortBy(k as SortKey)}>
									{label}{#if sortKey === k}<span class="dir" aria-hidden="true">{sortDir === 1 ? '▲' : '▼'}</span>{/if}
								</button>{/if}
							</th>
						{/each}
						<th scope="col">Actions</th>
					</tr>
				</thead>
				{#each groups as g (g.id)}
				<tbody>
					{#if groups.length > 1 || g.id}
						<tr class="group-row"><th scope="rowgroup" colspan={cols}><span class="tint" style:--role={g.color}>{g.name}</span> <span class="count">{g.rows.length}</span></th></tr>
					{/if}
					{#each g.rows as u (u.id)}
						{@const open = u.manageable || u.assignable || u.self || data.can.roles}
						<tr class:open={managing === u.id} class:disabled={u.status === 'disabled' || u.status === 'suspended'}>
							<td data-label="Member"><span class="user-cell"><UserAvatar user={u.avatar} size={30} decorative /><span class="who"><strong class="tint" style:--role={u.color}>{u.name || u.username}</strong><span class="sub-note">@{u.username}</span></span>{#if u.self}<span class="chip">You</span>{/if}</span></td>
							<td data-label="Account Type"><span class="chip" class:accent={u.type !== 'standard_user'}>{typeLabel(u.type)}</span>{#if u.type === 'operator_user' && !u.operator}<span class="sub-note">through a role</span>{/if}</td>
							<td data-label="Roles"><span class="role-chips">{#each u.roleIds as id (id)}{@const x = roleOf(id)}{#if x}<span class="chip role"><span class="dot" style:background={x.color ?? 'var(--ink-3)'} aria-hidden="true"></span>{x.name}</span>{/if}{:else}<span class="sub-note">None</span>{/each}</span>{#if u.overrides && u.overrides.campaign + u.overrides.directories}<span class="sub-note">+ own permissions</span>{/if}</td>
							<td data-label="Status">
								<span class="status {u.status}">{statusLabel(u.status)}</span>
								{#if u.invite}<span class="sub-note">{u.invite.purpose === 'reset' ? 'reset link' : 'invited'}, expires {timeUntil(u.invite.expiresAt)}</span>
								{:else if u.status === 'pending'}<span class="sub-note">no open invitation</span>{/if}
							</td>
							<td data-label="2FA"><span class="mfa {u.mfaStatus === 'Enabled' ? 'on' : u.mfaStatus === 'Disabled' ? 'off' : 'pending'}">{u.mfaStatus}</span>{#if u.mfaRequired}<span class="sub-note">Required: {u.mfaRequiredLabel}</span>{/if}</td>
							{#if data.can.accounts}<td data-label="Last Login">{#if u.lastLoginAt}<time datetime={u.lastLoginAt} title={exactTime(u.lastLoginAt)}>{timeAgo(u.lastLoginAt)}</time>{:else}Never{/if}</td>{/if}
							<td data-label="Actions">
								<button type="button" class="btn small" disabled={!open} title={open ? undefined : (u.blocked ?? undefined)} aria-expanded={managing === u.id} aria-controls="manage-{u.id}" onclick={() => toggle(u.id)}>
									<Icon name="pencil" size="sm" /> {managing === u.id ? 'Close' : u.manageable || u.assignable ? 'Manage' : 'View'}
								</button>
							</td>
						</tr>
						{#if managing === u.id}
							{@const fe = form && 'form' in form && form.form === 'update' && form.id === u.id ? errors : {}}
							{@const fv = form && 'form' in form && form.form === 'update' && form.id === u.id ? form.values : null}
							<tr class="manage-row">
								<td colspan={cols} id="manage-{u.id}">
									{#if u.self}
										<p class="hint">This is your own account{u.email ? ` (${u.email})` : ''}. Change your name, password and two-factor sign-in from <a href="/c/{data.campaign.slug}/profile">Your account</a>.{u.assignable ? '' : ' Nobody can change their own roles or account type.'}</p>
									{/if}
									{#if !u.self && u.blocked}<p class="hint">{u.blocked}</p>{/if}
									{#if !(u.assignable || u.manageable)}{@render own(u)}{/if}
									{#if u.assignable || u.manageable}
									<div class="manage" class:single={!u.manageable}>
										<div class="ops">
											{#if u.assignable}
												{#key u.roleIds.join()}
													<form method="POST" action="?/roles{stay}" class="ledger-form" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														{@render rolePicks(u.roleIds, `u-${u.id}`)}
														<div class="actions"><button class="btn small" class:primary={!u.manageable}>Save roles</button></div>
													</form>
												{/key}
											{/if}
											{@render own(u)}
											{#if data.can.types && u.manageable}
												{@const pick = typePick[u.id] ?? (u.operator ? 'operator_user' : 'standard_user')}
												<form method="POST" action="?/type{stay}" class="ledger-form" use:enhance={keep}>
													<input type="hidden" name="id" value={u.id} />
													<div class="field">
														<label for="u-{u.id}-type">Account type</label>
														<select id="u-{u.id}-type" name="type" value={pick} onchange={(e) => (typePick[u.id] = e.currentTarget.value)}>
															{#each data.types.filter((t) => t.id !== 'master_user') as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
														</select>
														{#if u.type === 'operator_user' && !u.operator}<p class="hint">An Operator User now because one of their roles has Administrator.</p>{/if}
													</div>
													{#if pick === 'operator_user' && !u.operator}{@render confirmOperator()}{/if}
													<div class="actions"><button class="btn small" disabled={pick === (u.operator ? 'operator_user' : 'standard_user')}>Change account type</button></div>
												</form>
											{/if}
										</div>
										{#if u.manageable}
										<div class="ops">
										<form method="POST" action="?/update{stay}" class="ledger-form" use:enhance={keep}>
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
											</div>
											<div class="actions"><button class="btn primary small">Save changes</button></div>
										</form>

											<h3>Access</h3>
											{#if u.linkBlocked}<p class="hint">{u.linkBlocked}</p>{/if}
											{#if u.status === 'pending' && !u.linkBlocked}
												<form method="POST" action="?/invite{stay}" class="op" use:enhance={keep}>
													<input type="hidden" name="id" value={u.id} />
													{@render expirySelect(`u-${u.id}-hours`)}
													<button class="btn small">{u.invite ? 'Regenerate invitation' : 'Generate invitation'}</button>
												</form>
											{/if}
											{#if u.status === 'active' && !u.linkBlocked}
												<form method="POST" action="?/reset{stay}" class="op" use:enhance={keep}>
													<input type="hidden" name="id" value={u.id} />
													{@render expirySelect(`u-${u.id}-rhours`, data.expiry.resetDefault)}
													<button class="btn small">{u.invite ? 'New password reset link' : 'Reset password'}</button>
												</form>
											{/if}
											<form method="POST" action="?/requireMfa{stay}" class="op" use:enhance={keep}>
												<input type="hidden" name="id" value={u.id} />
												<label class="inline check"><input type="checkbox" name="required" checked={u.mfaSwitch} onchange={(e) => e.currentTarget.form?.requestSubmit()} /> Require two-factor authentication</label>
												<noscript><button class="btn small">Save</button></noscript>
												{#if u.mfaRequired === 'role' || u.mfaRequired === 'type'}<span class="hint">{u.mfaRequired === 'type' ? 'Their account type' : 'One of their roles'} requires it anyway (Security settings).</span>{/if}
											</form>
											{#if u.mfa && !u.linkBlocked}
												<form method="POST" action="?/resetMfa{stay}" class="op" use:enhance={keep}>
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
													<form method="POST" action="?/revoke{stay}" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														<button class="btn small ghost">Revoke {u.invite.purpose === 'reset' ? 'reset link' : 'invitation'}</button>
													</form>
												{/if}
												{#if u.status === 'disabled' || u.status === 'suspended'}
													<form method="POST" action="?/enable{stay}" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														<button class="btn small">Reactivate</button>
													</form>
												{:else}
													<form method="POST" action="?/suspend{stay}" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														<button class="btn small">Suspend</button>
													</form>
													<form method="POST" action="?/disable{stay}" use:enhance={keep}>
														<input type="hidden" name="id" value={u.id} />
														<button class="btn small danger">Disable</button>
													</form>
												{/if}
												{#if confirmDelete === u.id}
													<form method="POST" action="?/delete{stay}" class="confirm" use:enhance={closeAfter}>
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
										{/if}
									</div>
									{/if}
									{#if permitting === u.id && data.access?.id === u.id}<MemberPermissions access={data.access} slug={data.campaign.slug} />{/if}
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
				{/each}
			</table>
		{/if}
	</section>

</div>

<style>
	/* a role's colour, moved towards the text colour so any choice stays readable on any theme */
	.tint {
		color: color-mix(in srgb, var(--role, var(--ink)) 50%, var(--ink));
	}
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
		background: var(--field);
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
		background: var(--field);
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
		background: var(--field);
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
	td[data-label='Account Type'] .chip {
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
		box-shadow: 0 0 6px color-mix(in srgb, var(--tone-ally) var(--glow), transparent);
	}
	.status.pending::before {
		background: var(--warn);
	}
	.status.disabled::before {
		background: var(--hidden);
	}
	.mfa {
		font-size: 0.85rem;
		white-space: nowrap;
	}
	.mfa.on {
		color: var(--tone-ally);
		font-weight: 600;
	}
	.mfa.pending {
		color: var(--warn);
		font-weight: 600;
	}
	.mfa.off {
		color: var(--ink-3);
	}
	.check {
		gap: 0.4rem;
		align-items: center;
	}
	.who {
		display: flex;
		flex-direction: column;
		line-height: 1.25;
	}
	.role-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	td .role-chips .chip {
		margin: 0;
	}
	.dot {
		flex: none;
		width: 0.65rem;
		height: 0.65rem;
		border-radius: 50%;
		border: 1px solid var(--rule-strong);
	}
	.group-row th {
		text-transform: none;
		letter-spacing: 0;
		font-size: 0.875rem;
		color: var(--ink-2);
		background: var(--surface-3);
	}
	.ledger-form .picks {
		flex-direction: row;
		flex-wrap: wrap;
		gap: 0.4rem 1.1rem;
	}
	.own {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.4rem;
		margin: 0.5rem 0;
	}
	.manage.single {
		grid-template-columns: minmax(0, 1fr);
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
		grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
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
		background: var(--field);
		color: var(--ink);
		font: inherit;
		width: 12rem;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.manage {
			grid-template-columns: 1fr;
		}
	}
	/* Phones: each account becomes a card */
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.filters {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
			gap: 0.6rem;
		}
		.filters .search {
			grid-column: 1 / -1;
		}
		.filters .inline {
			display: grid;
			gap: 0.2rem;
		}
		.filters select {
			width: 100%;
			min-width: 0;
		}
		table.users tr.group-row:not(.manage-row) {
			border: 0;
			background: none;
			padding: 0;
		}
		table.users tr.group-row th {
			display: block;
			border: 0;
			background: none;
			padding: 0.5rem 0 0;
		}
		table.users td > :global(.chip) {
			justify-self: start;
		}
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
