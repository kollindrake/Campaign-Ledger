<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import DirectoryAccess from '#lib/components/config/DirectoryAccess.svelte';
	import { PERMISSIONS, type Permission } from '#lib/permissions';
	import { tick } from 'svelte';

	let { data, form } = $props();
	type Role = (typeof data.roles)[number];

	const base = $derived(page.url.pathname);
	const custom = $derived(data.roles.filter((r) => !r.everyone));
	const everyone = $derived(data.roles.find((r) => r.everyone)!);
	const role = $derived<Role | null>(data.creating ? null : (data.roles.find((r) => r.id === data.selected) ?? null));
	const locked = $derived(role?.blocked ?? null);
	const GROUPS = [...new Set(PERMISSIONS.map((p) => p.group))];

	// ---------- the editor's working copy ----------
	const DEFAULT_COLOR = '#d78556';
	let name = $state('');
	let color = $state(DEFAULT_COLOR);
	let useColor = $state(false);
	let hoist = $state(false);
	let picked = $state<Permission[]>([]);
	let confirmed = $state(false);
	let confirmingDelete = $state(false);
	let filter = $state('');
	$effect.pre(() => {
		name = role?.name ?? '';
		color = role?.color ?? DEFAULT_COLOR;
		useColor = !!role?.color;
		hoist = role?.hoist ?? false;
		picked = [...(role?.permissions ?? [])];
		confirmed = false;
		confirmingDelete = false;
	});
	const elevating = $derived(picked.includes('administrator') && !role?.permissions.includes('administrator'));
	const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
	const dirty = $derived(
		data.creating || !role ? !!name.trim() : name !== role.name || hoist !== role.hoist || (useColor ? color : null) !== role.color || !same(picked, role.permissions)
	);
	const shown = $derived(data.permissions.filter((p) => !filter.trim() || `${p.label} ${p.detail}`.toLowerCase().includes(filter.trim().toLowerCase())));

	const save = () => async ({ result, update }: { result: { type: string; data?: Record<string, unknown> }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
		await update({ reset: false });
		if (result.type === 'success' && result.data?.select) await goto(`${base}?role=${result.data.select}`, { replace: true, reset: false });
	};
	const afterDelete = () => async ({ result, update }: { result: { type: string }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
		await update({ reset: false });
		if (result.type === 'success') await goto(base, { replace: true, reset: false });
	};

	// ---------- order: drag, or the arrow buttons ----------
	/** the highest place the viewer may use: just below their own highest role */
	const ceiling = $derived(data.me.rank === null ? custom.length : data.me.rank - 1);
	let status = $state('');
	let failed = $state(false);
	let dragging = $state<string | null>(null);
	let over = $state<string | null>(null);
	async function move(r: Role, to: number) {
		if (to === r.position) return;
		const fd = new FormData();
		fd.append('id', r.id);
		fd.append('to', String(to));
		const res = await fetch('?/move', { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } });
		const result = deserialize(await res.text());
		failed = result.type !== 'success';
		status = String((result.type === 'success' ? result.data?.message : result.type === 'failure' ? result.data?.error : null) ?? 'Could not move the role. Try again.');
		await invalidateAll();
	}
	async function nudge(r: Role, d: 1 | -1) {
		await move(r, r.position + d);
		await tick();
		document.getElementById(`role-${r.id}-${d > 0 ? 'up' : 'down'}`)?.focus();
	}
	const canDrop = (target: Role) => !!dragging && target.id !== dragging && !target.blocked && target.position <= ceiling;
	function drop(target: Role) {
		const r = custom.find((x) => x.id === dragging);
		dragging = over = null;
		if (r) move(r, target.position);
	}
</script>

<svelte:head><title>Roles · Campaign Settings · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">Accounts & Roles</p>
	<div class="head">
		<h1>Roles</h1>
		{#if !data.creating}<a class="btn primary" href="{base}?new"><Icon name="plus" size="md" /> New role</a>{/if}
	</div>
	<p class="lede">
		Everyone who signs in has <strong>@everyone</strong>, plus any roles you give them. Permissions add up: a box left empty never takes away what another role gives. Higher roles
		outrank lower ones, and nobody can manage a member or role at or above their own highest role{data.me.rank === null
			? '. As the Master User, you have no such limit'
			: data.me.top
				? `. Yours is ${data.me.top}`
				: '. You have no role yet, so you can’t change any'}.
	</p>

	{#if form?.message}<p class="callout ok" role="status">{form.message}</p>{/if}
	{#if form?.error}<p class="callout bad" role="alert">{form.error}</p>{/if}

	<div class="cols">
		<section class="panel list" aria-labelledby="list-h">
			<h2 id="list-h">Order <span class="n">highest first</span></h2>
			<p class="visually-hidden" role="status">{status}</p>
			{#if failed}<p class="form-error" role="alert">{status}</p>{/if}
			<ol>
				{#each custom as r (r.id)}
					{@const up = r.blocked ? r.blocked : r.position >= ceiling ? 'Already as high as you can move it' : null}
					{@const down = r.blocked ? r.blocked : r.position <= 1 ? 'Already lowest' : null}
					<li
						class="role"
						class:current={role?.id === r.id}
						class:over={over === r.id}
						class:dragging={dragging === r.id}
						ondragover={(e) => {
							if (!canDrop(r)) return;
							e.preventDefault();
							over = r.id;
						}}
						ondragleave={() => over === r.id && (over = null)}
						ondrop={(e) => {
							e.preventDefault();
							drop(r);
						}}
					>
						<span
							class="grip"
							class:off={!!r.blocked}
							draggable={!r.blocked}
							role="presentation"
							ondragstart={(e) => {
								dragging = r.id;
								e.dataTransfer?.setData('text/plain', r.name);
							}}
							ondragend={() => (dragging = over = null)}
						>
							<Icon name={r.blocked ? 'lock' : 'grip-vertical'} size="sm" />
						</span>
						<a href="{base}?role={r.id}" aria-current={role?.id === r.id ? 'true' : undefined} data-sveltekit-noscroll>
							<span class="dot" style:background={r.color ?? 'var(--ink-3)'} aria-hidden="true"></span>
							<span class="r-name">{r.name}</span>
							{#if r.permissions.includes('administrator')}<span class="chip accent">Admin</span>{/if}
							<span class="count" title="{r.memberCount} {r.memberCount === 1 ? 'member' : 'members'}">{r.memberCount}</span>
						</a>
						<span class="move">
							<button type="button" class="icon-only" id="role-{r.id}-up" disabled={!!up} data-tip={up ?? 'Move up'} aria-label="Move {r.name} up" onclick={() => nudge(r, 1)}><Icon name="chevron-up" size="sm" /></button>
							<button type="button" class="icon-only" id="role-{r.id}-down" disabled={!!down} data-tip={down ?? 'Move down'} aria-label="Move {r.name} down" onclick={() => nudge(r, -1)}><Icon name="chevron-down" size="sm" /></button>
						</span>
					</li>
				{/each}
				<li class="role base" class:current={role?.everyone}>
					<span class="grip off"><Icon name="users" size="sm" /></span>
					<a href="{base}?role={everyone.id}" aria-current={role?.everyone ? 'true' : undefined} data-sveltekit-noscroll>
						<span class="r-name">{everyone.name}</span><span class="hint">always last</span><span class="count">{everyone.memberCount}</span>
					</a>
				</li>
			</ol>
		</section>

		<section class="panel editor" aria-labelledby="ed-h">
			<h2 id="ed-h">
				{#if data.creating}New role{:else if role}{#if role.color}<span class="dot" style:background={role.color} aria-hidden="true"></span>{/if}{role.name}{/if}
			</h2>
			{#if locked}<p class="callout"><Icon name="lock" size="sm" /> {locked}</p>{/if}
			{#if role?.everyone}<p class="hint">What every signed-in member can do. Visitors who are not signed in only ever see the public site, whatever is set here.</p>{/if}

			<form method="POST" action={data.creating ? '?/create' : '?/update'} class="ledger-form" use:enhance={save}>
				{#if role}<input type="hidden" name="id" value={role.id} />{/if}
				<fieldset class="plain" disabled={!!locked}>
					{#if role?.everyone}
						<input type="hidden" name="name" value={role.name} />
					{:else}
						<div class="look">
							<div class="field grow"><label for="r-name">Name</label><input id="r-name" name="name" bind:value={name} required maxlength={data.nameMax} autocomplete="off" /></div>
							<div class="field">
								<label class="check"><input type="checkbox" name="useColor" bind:checked={useColor} /> Name colour</label>
								<input type="color" name="color" bind:value={color} disabled={!useColor} aria-label="Role colour" />
							</div>
						</div>
						<label class="check"><input type="checkbox" name="hoist" bind:checked={hoist} /> <span>List its members separately <span class="hint">in the member list, under their highest role with this on</span></span></label>
					{/if}

					<div class="perm-head">
						<h3>Default visibility and actions</h3>
						<input type="search" bind:value={filter} placeholder="Find a permission" aria-label="Find a permission" />
					</div>
					<!-- permissions the filter hides are still part of the role -->
					{#each picked.filter((id) => !shown.some((p) => p.id === id)) as id (id)}<input type="hidden" name="permissions" value={id} />{/each}
					{#each GROUPS as g (g)}
						{@const list = shown.filter((p) => p.group === g && !(role?.everyone && p.id === 'administrator'))}
						{#if list.length}
							<div class="group" class:elevated={g === 'Elevated'} role="group" aria-label={g}>
								<p class="kicker">{g}</p>
								{#each list as p (p.id)}
									{@const missing = !p.held}
									<label class="perm" class:missing>
										<input type="checkbox" name="permissions" value={p.id} bind:group={picked} disabled={missing} aria-describedby="p-{p.id}" />
										<span>
											<strong>{p.label}</strong>
											<span class="hint" id="p-{p.id}">{p.detail}{missing ? ' You don’t have this yourself, so you can’t change it.' : ''}</span>
										</span>
									</label>
									{#if missing && picked.includes(p.id)}<input type="hidden" name="permissions" value={p.id} />{/if}
								{/each}
							</div>
						{/if}
					{/each}
					{#if !shown.length}<p class="empty">No permission matches “{filter}”.</p>{/if}

					{#if elevating}
						<div class="callout bad">
							<p><strong>This makes {role ? `all ${role.memberCount} ${role.memberCount === 1 ? 'member' : 'members'} of this role` : 'everyone you give this role'} an Operator User.</strong> They get every permission and no directory can shut them out, for as long as they hold the role.</p>
							<label class="check"><input type="checkbox" name="confirmAdministrator" bind:checked={confirmed} /> Yes, give this role Administrator</label>
						</div>
					{/if}
					<div class="actions">
						<button class="btn primary" disabled={!dirty || (elevating && !confirmed)}>{data.creating ? 'Create role' : 'Save role'}</button>
						{#if data.creating}<a class="btn ghost" href={base}>Cancel</a>{/if}
						{#if dirty && role}<span class="hint">Unsaved changes</span>{/if}
					</div>
				</fieldset>
			</form>

			{#if role}
				<h3 id="dir-h">Directories</h3>
				<p class="hint">Where {role.everyone ? 'members without other roles' : 'members with this role'} can go. Set a directory apart to open or close it for the role; exceptions for one person are under <a href="/c/{data.campaign.slug}/configuration/users/accounts">Members</a>.</p>
				<DirectoryAccess rows={data.directories} slug={data.campaign.slug} focus="role={role.id}" who={role.name} editable={!locked} />
			{/if}
			{#if role && !role.everyone}
				<h3 id="mem-h">Members <span class="n">{role.memberCount}</span></h3>
				{#if role.members.length}
					<ul class="members" aria-labelledby="mem-h">
						{#each role.members as m (m.id)}<li><UserAvatar user={m.avatar} size={24} decorative /> {m.name}</li>{/each}
						{#if role.memberCount > role.members.length}<li class="hint">and {role.memberCount - role.members.length} more</li>{/if}
					</ul>
				{:else}<p class="hint">Nobody has it yet.</p>{/if}
				<p class="hint">Give or take roles from <a href="/c/{data.campaign.slug}/configuration/users/accounts">Members</a>. What a role may do in one directory is set in <a href="/c/{data.campaign.slug}/configuration/structure/directories">Directory Manager</a>.</p>

				{#if !locked}
					<div class="delete">
						{#if confirmingDelete}
							<form method="POST" action="?/delete" use:enhance={afterDelete}>
								<input type="hidden" name="id" value={role.id} />
								<p>Delete “{role.name}”? {role.memberCount} {role.memberCount === 1 ? 'member loses' : 'members lose'} it, and its directory settings go too.</p>
								<button class="btn danger">Delete role</button>
								<button type="button" class="btn ghost" onclick={() => (confirmingDelete = false)}>Keep it</button>
							</form>
						{:else}
							<button type="button" class="btn danger small" onclick={() => (confirmingDelete = true)}><Icon name="trash-2" size="sm" /> Delete role</button>
						{/if}
					</div>
				{/if}
			{/if}
		</section>
	</div>
</div>

<style>
	.page {
		max-width: 76rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
		justify-content: space-between;
	}
	.lede {
		max-width: 48rem;
		margin: 0.5rem 0 1.25rem;
		color: var(--ink-2);
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(17rem, 22rem) minmax(0, 1fr);
		gap: 1.25rem;
		align-items: start;
	}
	.panel {
		padding: 1rem 1.1rem;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 1.2rem;
		margin-bottom: 0.7rem;
		overflow-wrap: anywhere;
	}
	h3 {
		font-size: 1.05rem;
	}
	.n,
	.hint {
		font-family: var(--font-ui);
		font-size: 0.8125rem;
		font-weight: 400;
		color: var(--ink-3);
	}
	ol,
	.members {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.role {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		border-bottom-color: var(--rule);
	}
	.role.current {
		background: var(--surface-3);
		border-color: var(--rule-strong);
	}
	.role.dragging {
		opacity: 0.45;
	}
	.role.over {
		outline: 2px dashed var(--accent);
	}
	.role a {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.55rem 0.2rem;
		color: var(--ink);
		text-decoration: none;
	}
	.role a:hover .r-name {
		text-decoration: underline;
	}
	.r-name {
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.count {
		margin-left: auto;
		font-size: 0.8125rem;
		color: var(--ink-3);
		font-variant-numeric: tabular-nums;
	}
	.grip {
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 2.25rem;
		color: var(--ink-3);
		cursor: grab;
	}
	.grip.off {
		cursor: default;
	}
	.move {
		display: inline-flex;
	}
	.move .icon-only {
		width: 1.75rem;
		height: 1.9rem;
	}
	.base {
		margin-top: 0.4rem;
	}
	.dot {
		flex: none;
		width: 0.8rem;
		height: 0.8rem;
		border-radius: 50%;
		border: 1px solid var(--rule-strong);
	}
	.ledger-form fieldset.plain {
		border: 0;
		padding: 0;
	}
	.look {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1.25rem;
		align-items: end;
	}
	.look .grow {
		flex: 1 1 14rem;
	}
	.perm-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		margin-top: 0.4rem;
	}
	.ledger-form .perm-head input {
		width: 14rem;
	}
	.group {
		display: flex;
		flex-direction: column;
		padding-top: 0.6rem;
		border-top: 1px solid var(--rule);
	}
	.ledger-form .perm {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		padding: 0.45rem 0;
		font-weight: 400;
	}
	.perm input {
		margin-top: 0.25rem;
	}
	.perm .hint {
		display: block;
	}
	.perm.missing strong {
		color: var(--ink-3);
	}
	.members {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
		margin: 0.4rem 0 0.6rem;
	}
	.members li {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	h3#mem-h {
		margin-top: 1.4rem;
		padding-top: 1rem;
		border-top: 1px solid var(--rule);
	}
	.delete {
		margin-top: 1rem;
	}
	.delete p {
		margin-bottom: 0.5rem;
	}
	@media (max-width: 860px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
		.move .icon-only {
			width: 2.5rem;
			height: 2.5rem;
		}
	}
</style>
