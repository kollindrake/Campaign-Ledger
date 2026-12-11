<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Art from '#lib/components/Art.svelte';
	import DashboardPreview from '#lib/components/DashboardPreview.svelte';
	import { LAYOUT_LABELS } from '#lib/nav';
	import { cloneSettings, diffSettings, type SettingsDraft } from '#lib/preview';
	import { formatDate, formatDateTime } from '#lib/time';
	import { tick } from 'svelte';

	let { data, form } = $props();
	const s = $derived(data.settings);
	const initialSettings = () => cloneSettings(data.settings);
	const currentKey = () => JSON.stringify({ campaignId: data.campaign.id, settings: data.settings });

	let draft = $state<SettingsDraft>(initialSettings());
	let syncedKey = $state(currentKey());

	$effect(() => {
		const nextKey = currentKey();
		if (nextKey !== syncedKey) {
			draft = cloneSettings(data.settings);
			syncedKey = nextKey;
			confirmRemoveId = '';
			confirmPromoteId = '';
			confirmStepDown = false;
		}
	});

	const coverLabels = $derived(Object.fromEntries(data.covers.map((c) => [c.key, c.label])));
	const changes = $derived(diffSettings(s, draft, { layouts: LAYOUT_LABELS, covers: coverLabels }));
	const hasChanges = $derived(changes.length > 0);

	function resetDraft() {
		draft = cloneSettings(data.settings);
	}

	let copiedToken = $state('');
	let confirmRemoveId = $state('');
	let confirmPromoteId = $state('');
	let confirmStepDown = $state(false);
	const initialInviteDuration = () => data.defaultInviteDuration;
	let inviteDuration = $state(initialInviteDuration());
	async function copyInvite(token: string) {
		const url = `${page.url.origin}/invite/${token}`;
		try {
			await navigator.clipboard.writeText(url);
			copiedToken = token;
			setTimeout(() => {
				if (copiedToken === token) copiedToken = '';
			}, 2500);
		} catch {
			copiedToken = '';
		}
	}

	const typeLabel: Record<string, string> = {
		intro: 'Introduction',
		feature: 'Featured entry',
		activity: 'Recently edited',
		roster: 'Character portraits',
		calendars: 'Calendars',
		'directory-characters': 'Character directory',
		'directory-sessions': 'Session directory'
	};
	const layoutDescriptions: Record<string, string> = {
		explore: 'A broad overview for world-building, featured lore, and recent activity.',
		session: 'Keep people and campaign dates easy to find during play.',
		directory: 'Browse compact, filterable character and session lists.'
	};
</script>

<svelte:head><title>Campaign configuration · {data.campaign.name}</title></svelte:head>

<div class="page">
	<header class="page-head">
		<p class="kicker">{data.campaign.name} <span aria-hidden="true">/</span> GM tools</p>
		<h1>Campaign configuration</h1>
		<p class="intro">Shape your campaign’s identity, shared dashboard, and navigation. Preview changes locally before saving for everyone.</p>
		<a class="preview-jump" href="#dashboard-preview">
			Jump to live preview{#if hasChanges} ({changes.length} unsaved){/if}
		</a>
	</header>

	<div class="workspace">
		<div class="forms-col">
		<form
			id="settings-form"
			class="settings-form"
			method="POST"
			action="?/save"
			use:enhance={() =>
				async ({ update, result }) => {
					await update({ reset: false });
					if (result.type === 'success') {
						draft = cloneSettings(data.settings);
						syncedKey = currentKey();
					}
					if (result.type === 'success' && result.data?.moved) {
						await tick();
						document.getElementById(`move-${result.data.moved}`)?.focus();
					}
				}}
		>
			<fieldset class="setting-card identity-card">
				<legend><span class="step">01</span><span>Campaign identity</span></legend>
				<p class="help">Shown in the campaign sidebar banner, the dashboard intro, and the campaign switcher.</p>
				<div class="identity-fields">
					<div class="field-group">
						<label class="field-label" for="campaign-name">Campaign name</label>
						<input
							id="campaign-name"
							class="title"
							type="text"
							name="name"
							maxlength="80"
							required
							bind:value={draft.name}
						/>
					</div>
					<div class="field-group">
						<label class="field-label" for="campaign-tagline">Tagline</label>
						<input
							id="campaign-tagline"
							class="title"
							type="text"
							name="tagline"
							maxlength="160"
							placeholder="Short subtitle for this campaign"
							bind:value={draft.tagline}
						/>
						<p class="field-hint">Optional short line shown beneath the campaign title and in the switcher.</p>
					</div>
				</div>
			</fieldset>

			<fieldset class="setting-card section-card">
				<legend><span class="step">02</span><span>Dashboard sections</span></legend>
				<p class="help">Choose what appears on the campaign home page, rename a heading, or adjust its reading order.</p>
				<ol class="sections">
					{#each draft.sections as sec, i (sec.id)}
						<li>
							<label class="enable-control" for="en-{sec.id}">
								<input type="checkbox" id="en-{sec.id}" name="enabled:{sec.id}" bind:checked={sec.enabled} />
								<span class="visually-hidden">Show {typeLabel[sec.type]} on dashboard</span>
							</label>
							<div class="section-name">
								<span class="type">{typeLabel[sec.type]}</span>
								<span class="section-hint">Show or hide this section on the dashboard</span>
							</div>
							<label class="title-wrap">
								<span class="visually-hidden">Dashboard heading for {typeLabel[sec.type]}</span>
								<input class="title" id="ti-{sec.id}" name="title:{sec.id}" bind:value={sec.title} />
							</label>
							<span class="moves" aria-label="Change section order">
								<button class="move-btn" id="move-{sec.id}:up" name="move" value="{sec.id}:up" disabled={i === 0} aria-label="Move {typeLabel[sec.type]} up" title="Move up">↑</button>
								<button class="move-btn" id="move-{sec.id}:down" name="move" value="{sec.id}:down" disabled={i === draft.sections.length - 1} aria-label="Move {typeLabel[sec.type]} down" title="Move down">↓</button>
							</span>
						</li>
					{/each}
				</ol>
			</fieldset>

			<fieldset class="setting-card">
				<legend><span class="step">03</span><span>Navigation</span></legend>
				<p class="help">Choose which collections appear in the campaign menu. A group is shown only when the viewer has entries they can open.</p>
				<div class="option-list">
					{#each data.groups as g (g.id)}
						<label class="option-row">
							<input type="checkbox" name="nav" value={g.id} bind:group={draft.navGroups} />
							<span class="option-copy"><strong>{g.label}</strong><small>Collection links in the campaign menu</small></span>
						</label>
					{/each}
				</div>
			</fieldset>

			<fieldset class="setting-card">
				<legend>
					<span class="step">04</span>
					<span>Dashboard arrangement</span>
					<span class="legend-badges">
						<span class="chip">Active: {LAYOUT_LABELS[s.layout]}</span>
						{#if draft.layout !== s.layout}
							<span class="chip accent">Draft: {LAYOUT_LABELS[draft.layout]}</span>
						{/if}
					</span>
				</legend>
				<p class="help">Choose how sections are arranged on the campaign home page. Your enabled sections above stay in the same reading order.</p>
				<div class="layout-options" aria-label="Choose a dashboard layout">
					{#each Object.entries(LAYOUT_LABELS) as [id, label]}
						<label class="layout-option">
							<input type="radio" name="layout" value={id} bind:group={draft.layout} />
							<span class="layout-copy"><strong>{label}</strong><small>{layoutDescriptions[id]}</small></span>
						</label>
					{/each}
				</div>
			</fieldset>

			<fieldset class="setting-card">
				<legend><span class="step">05</span><span>Campaign cover</span></legend>
				<p class="help">Sets the artwork banner at the top of the campaign sidebar and in the campaign switcher.</p>
				<div class="covers">
					{#each data.covers as c (c.key)}
						<label class="cover">
							<input type="radio" name="cover" value={c.key} bind:group={draft.coverPreset} />
							<Art art={c.art} class="cover-art" />
							<span class="cover-label">{c.label}</span>
						</label>
					{/each}
				</div>
			</fieldset>

			<fieldset class="setting-card accent-card">
				<legend><span class="step">06</span><span>Campaign accent</span></legend>
				<p class="help">Controls links, active navigation, and highlights across this campaign. Contrast is adjusted automatically for light and dark themes.</p>
				<div class="color-field">
					<label for="accent">Accent colour</label>
					<div class="color-control">
						<input
							id="accent"
							type="color"
							name="accent"
							value={draft.accent}
							oninput={(e) => (draft.accent = e.currentTarget.value)}
						/>
						<code>{draft.accent}</code>
					</div>
				</div>
			</fieldset>

			<div class="save-bar">
				<p class="save-note">
					{hasChanges ? 'Unsaved preview changes — save to update the shared campaign dashboard.' : 'Changes apply to the shared campaign dashboard.'}
				</p>
				<div class="save">
					<p class="save-status" class:error={Boolean(form?.message)} role="status">{form?.message ?? (form?.saved ? 'Settings saved.' : '')}</p>
					<button class="btn primary">Save configuration</button>
				</div>
			</div>
		</form>

		<section class="setting-card invite-card" aria-labelledby="invites-heading">
			<div class="invite-head">
				<h2 id="invites-heading"><span class="step">07</span><span>Members &amp; player invitations</span></h2>
				<p class="help">Generate a single-use link to invite a player to {data.campaign.name}. Invited players only see shared entries—GM-only entries and notes stay hidden. Promote a player to co-GM to share campaign management or let another GM step down.</p>
			</div>

			{#if form?.memberStatus || form?.memberError}
				<p class="card-status" class:error={Boolean(form?.memberError)} role="status">
					{form?.memberError ?? form?.memberStatus}
				</p>
			{/if}

			<ul class="member-list" aria-label="Campaign members">
				{#each data.members as m (m.id)}
					<li
						class="member-row"
						class:confirming={confirmRemoveId === m.id || (confirmStepDown && m.id === data.viewer.id)}
						class:confirming-promote={confirmPromoteId === m.id}
					>
						<div class="member-info">
							<span class="member-name">{m.name}</span>
							<span class="chip" class:accent={m.role === 'gm'}>{m.role === 'gm' ? 'GM' : 'Player'}</span>
						</div>
						{#if m.role === 'gm' && m.id === data.viewer.id && data.canStepDown}
							{#if confirmStepDown}
								<div class="member-confirm">
									<span class="confirm-prompt">Step down to player? You will lose GM access.</span>
									<form
										method="POST"
										action="?/stepDown"
										use:enhance={() =>
											async ({ update, result }) => {
												await update({ reset: false });
												if (result.type !== 'redirect') confirmStepDown = false;
											}}
									>
										<button class="btn compact danger">Confirm step down</button>
									</form>
									<button type="button" class="btn compact ghost" onclick={() => (confirmStepDown = false)}>
										Cancel
									</button>
								</div>
							{:else}
								<div class="member-actions">
									<button
										type="button"
										class="btn compact ghost danger-text"
										onclick={() => {
											confirmStepDown = true;
											confirmPromoteId = '';
											confirmRemoveId = '';
										}}
									>
										Step down to player
									</button>
								</div>
							{/if}
						{:else if m.role !== 'gm'}
							{#if confirmPromoteId === m.id}
								<div class="member-confirm">
									<span class="confirm-prompt promote">Make {m.name} a co-GM?</span>
									<form
										method="POST"
										action="?/promoteMember"
										use:enhance={() =>
											async ({ update, result }) => {
												await update({ reset: false });
												if (result.type === 'success') confirmPromoteId = '';
											}}
									>
										<input type="hidden" name="userId" value={m.id} />
										<button class="btn compact primary">Confirm promote</button>
									</form>
									<button type="button" class="btn compact ghost" onclick={() => (confirmPromoteId = '')}>
										Cancel
									</button>
								</div>
							{:else if confirmRemoveId === m.id}
								<div class="member-confirm">
									<span class="confirm-prompt">Remove {m.name}?</span>
									<form
										method="POST"
										action="?/removeMember"
										use:enhance={() =>
											async ({ update, result }) => {
												await update({ reset: false });
												if (result.type === 'success') confirmRemoveId = '';
											}}
									>
										<input type="hidden" name="userId" value={m.id} />
										<button class="btn compact danger">Confirm remove</button>
									</form>
									<button type="button" class="btn compact ghost" onclick={() => (confirmRemoveId = '')}>
										Cancel
									</button>
								</div>
							{:else}
								<div class="member-actions">
									<button
										type="button"
										class="btn compact ghost"
										aria-label="Promote {m.name} to co-GM"
										onclick={() => {
											confirmPromoteId = m.id;
											confirmRemoveId = '';
											confirmStepDown = false;
										}}
									>
										Make co-GM
									</button>
									<button
										type="button"
										class="btn compact ghost danger-text"
										aria-label="Remove {m.name}"
										onclick={() => {
											confirmRemoveId = m.id;
											confirmPromoteId = '';
											confirmStepDown = false;
										}}
									>
										Remove
									</button>
								</div>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>

			<form
				method="POST"
				action="?/invite"
				use:enhance={() =>
					async ({ update }) => {
						await update({ reset: false });
					}}
				class="invite-actions"
			>
				<label class="invite-duration" for="invite-expires-in">
					<span>Expires after</span>
					<select id="invite-expires-in" name="expiresIn" bind:value={inviteDuration}>
						{#each data.inviteDurations as opt (opt.id)}
							<option value={opt.id}>{opt.label}</option>
						{/each}
					</select>
				</label>
				<button class="btn">Generate player invite link</button>
			</form>

			{#if form?.inviteStatus || form?.inviteError}
				<p class="card-status" class:error={Boolean(form?.inviteError)} role="status">
					{form?.inviteError ?? form?.inviteStatus}
				</p>
			{/if}

			{#if data.invites.length}
				<ul class="invite-list" aria-label="Active invite links">
					{#each data.invites as inv (inv.token)}
						{@const inviteUrl = `${page.url.origin}/invite/${inv.token}`}
						<li class="invite-row" class:newest={form?.inviteToken === inv.token}>
							<div class="invite-main">
								<input
									class="invite-input"
									type="text"
									readonly
									value={inviteUrl}
									aria-label="Campaign invite link"
									onclick={(e) => e.currentTarget.select()}
								/>
								<div class="invite-row-actions">
									<button type="button" class="btn" onclick={() => copyInvite(inv.token)}>
										{copiedToken === inv.token ? 'Copied' : 'Copy link'}
									</button>
									<form
										method="POST"
										action="?/revokeInvite"
										use:enhance={() =>
											async ({ update, result }) => {
												await update({ reset: false });
												if (result.type === 'success' && copiedToken === inv.token) copiedToken = '';
											}}
									>
										<input type="hidden" name="token" value={inv.token} />
										<button class="btn danger-text" aria-label="Revoke invite link">Revoke</button>
									</form>
								</div>
							</div>
							<p class="invite-meta">
								Expires <time datetime={inv.expiresAt} title={formatDateTime(inv.expiresAt)}>{formatDate(inv.expiresAt)}</time>
							</p>
						</li>
					{/each}
				</ul>
			{/if}

			{#if data.inviteHistory.length}
				<details class="invite-history">
					<summary class="invite-history-summary">
						<span>Recent invite history</span>
						<span class="chip">{data.inviteHistory.length}</span>
					</summary>
					<ul class="invite-history-list" aria-label="Recent invite history">
						{#each data.inviteHistory as item (item.token)}
							<li class="invite-history-row">
								<div class="invite-history-info">
									<span class="chip" class:accent={item.status === 'accepted'} class:gm={item.status === 'revoked'}>
										{item.status === 'accepted' ? 'Accepted' : item.status === 'revoked' ? 'Revoked' : 'Expired'}
									</span>
									<span class="invite-history-detail">
										{#if item.status === 'accepted'}
											{item.usedByName ?? 'Unknown player'} joined
										{:else if item.status === 'revoked'}
											Invite link revoked
										{:else}
											Invite link expired
										{/if}
									</span>
								</div>
								<time class="invite-history-time" datetime={item.at}>
									{formatDateTime(item.at)}
								</time>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
		</section>
		</div>

		<aside class="preview-rail" aria-label="Local dashboard preview">
			<DashboardPreview
				campaign={data.campaign}
				saved={s}
				{draft}
				covers={data.covers}
				groups={data.groups}
				onReset={resetDraft}
			/>
		</aside>
	</div>
</div>

<style>
	.page {
		max-width: 84rem;
		margin: 0 auto;
	}
	.page-head {
		max-width: 48rem;
		padding: 0.35rem 0 1.25rem;
	}
	h1 {
		font-size: clamp(2rem, 4vw, 2.8rem);
		margin: 0.35rem 0 0.45rem;
	}
	.kicker span {
		color: var(--accent);
		padding: 0 0.25rem;
	}
	.intro,
	.help {
		color: var(--ink-3);
		font-size: 0.9375rem;
		max-width: 62ch;
	}
	.preview-jump {
		display: none;
		margin-top: 0.65rem;
		font-size: 0.9rem;
		font-weight: 700;
	}
	.workspace {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(21rem, 26rem);
		gap: 1.5rem;
		align-items: start;
		margin-top: 0.75rem;
	}
	.preview-rail {
		position: sticky;
		top: 1.25rem;
		min-width: 0;
	}
	.forms-col {
		display: flex;
		flex-direction: column;
		gap: 1.15rem;
		min-width: 0;
	}
	.settings-form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
	}
	.invite-card {
		border: 1px solid var(--rule);
		border-radius: calc(var(--radius) + 2px);
		background: var(--surface);
		box-shadow: var(--shadow);
		padding: 1.1rem clamp(1rem, 2.5vw, 1.4rem) 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}
	.invite-head h2 {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.3rem;
		display: flex;
		align-items: center;
		gap: 0.65rem;
		margin-bottom: 0.25rem;
	}
	.card-status {
		font-size: 0.84rem;
		font-weight: 700;
		color: var(--accent);
	}
	.card-status.error {
		color: var(--hidden);
	}
	.member-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.member-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem 0.75rem;
		padding: 0.45rem 0.75rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--paper);
		font-size: 0.875rem;
		min-height: 2.75rem;
	}
	.member-row.confirming {
		border-color: color-mix(in srgb, var(--hidden) 45%, var(--rule));
		background: color-mix(in srgb, var(--hidden) 7%, var(--paper));
	}
	.member-row.confirming-promote {
		border-color: var(--accent-rule);
		background: var(--accent-soft);
	}
	.member-info {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}
	.member-name {
		font-weight: 700;
	}
	.member-actions {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.member-confirm {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.confirm-prompt {
		font-size: 0.82rem;
		font-weight: 700;
		color: var(--hidden);
		margin-right: 0.15rem;
	}
	.confirm-prompt.promote {
		color: var(--accent);
	}
	.btn.compact {
		min-height: 2rem;
		padding: 0.25rem 0.65rem;
		font-size: 0.82rem;
	}
	.btn.danger {
		background: var(--hidden);
		border-color: var(--hidden);
		color: #fff;
	}
	@media (prefers-color-scheme: dark) {
		.btn.danger {
			color: var(--paper);
		}
	}
	.btn.danger:hover {
		filter: brightness(1.08);
	}
	.btn.danger-text {
		color: var(--hidden);
	}
	.btn.danger-text:hover {
		background: color-mix(in srgb, var(--hidden) 12%, var(--surface));
		border-color: color-mix(in srgb, var(--hidden) 40%, var(--rule));
	}
	.invite-actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.65rem;
	}
	.invite-duration {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.875rem;
		font-weight: 700;
		color: var(--ink-2);
	}
	.invite-duration select {
		min-height: 2.5rem;
		padding: 0.4rem 0.7rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
		font-weight: 400;
		cursor: pointer;
	}
	.invite-duration select:focus {
		background: var(--surface);
	}
	.invite-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.invite-row {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.45rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--paper);
	}
	.invite-main {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.invite-meta {
		font-size: 0.78rem;
		color: var(--ink-3);
		padding: 0 0.4rem 0.1rem;
	}
	.invite-row.newest {
		border-color: var(--accent-rule);
		background: var(--accent-soft);
	}
	.invite-input {
		flex: 1 1 14rem;
		min-width: 0;
		border: 0;
		background: transparent;
		font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace;
		font-size: 0.82rem;
		color: var(--ink);
		padding: 0.25rem 0.4rem;
	}
	.invite-row-actions {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.invite-history {
		border-top: 1px solid var(--rule);
		padding-top: 0.75rem;
	}
	.invite-history-summary {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		cursor: pointer;
		font-size: 0.875rem;
		font-weight: 700;
		color: var(--ink-2);
	}
	.invite-history-summary:hover {
		color: var(--ink);
	}
	.invite-history-list {
		list-style: none;
		margin: 0.6rem 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.invite-history-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.35rem 0.75rem;
		padding: 0.45rem 0.7rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--paper);
		font-size: 0.84rem;
	}
	.invite-history-info {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.invite-history-detail {
		color: var(--ink-2);
	}
	.invite-history-time {
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	fieldset {
		min-width: 0;
		border: 1px solid var(--rule);
		border-radius: calc(var(--radius) + 2px);
		background: var(--surface);
		box-shadow: var(--shadow);
		padding: 1.1rem clamp(1rem, 2.5vw, 1.5rem) 1.25rem;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	legend {
		float: left;
		width: 100%;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.3rem;
		padding: 0;
		margin-bottom: 0.1rem;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem 0.65rem;
	}
	.legend-badges {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-left: auto;
		font-family: var(--font-ui);
	}
	.identity-fields {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		margin-top: 0.15rem;
	}
	.field-group {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.field-label {
		font-size: 0.875rem;
		font-weight: 700;
	}
	.field-hint {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	legend + * {
		clear: both;
	}
	.step {
		display: grid;
		place-items: center;
		width: 1.8rem;
		height: 1.8rem;
		border-radius: 50%;
		background: var(--accent-soft);
		color: var(--accent);
		font-family: var(--font-ui);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.04em;
	}
	.sections {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--rule);
	}
	.sections li {
		display: grid;
		grid-template-columns: 2.25rem minmax(9rem, 0.85fr) minmax(10rem, 1.4fr) auto;
		gap: 0.75rem;
		align-items: center;
		padding: 0.65rem 0.15rem;
		border-bottom: 1px solid var(--rule);
	}
	.type {
		font-weight: 700;
	}
	.section-name {
		display: flex;
		flex-direction: column;
		line-height: 1.25;
	}
	.section-hint {
		color: var(--ink-3);
		font-size: 0.76rem;
		margin-top: 0.18rem;
	}
	.enable-control {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: var(--radius-sm);
		background: var(--paper);
		border: 1px solid var(--rule);
		cursor: pointer;
	}
	input[type='checkbox'],
	input[type='radio'] {
		accent-color: var(--accent);
		width: 1.1rem;
		height: 1.1rem;
		cursor: pointer;
	}
	.title {
		width: 100%;
		min-height: 2.65rem;
		padding: 0.5rem 0.7rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		min-width: 0;
	}
	.title:focus {
		background: var(--surface);
	}
	.moves {
		display: flex;
		gap: 0.25rem;
	}
	.move-btn {
		display: grid;
		place-items: center;
		width: 2.35rem;
		height: 2.35rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink-2);
		font-size: 1.1rem;
		cursor: pointer;
	}
	.move-btn:hover:not(:disabled) {
		border-color: var(--accent);
		color: var(--accent);
		background: var(--accent-soft);
	}
	.move-btn:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}
	.option-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.15rem;
	}
	.option-row {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		padding: 0.75rem 0.85rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--paper);
		cursor: pointer;
	}
	.option-row:has(input:checked) {
		border-color: var(--accent-rule);
		background: var(--accent-soft);
	}
	.option-copy {
		display: flex;
		flex-direction: column;
		line-height: 1.3;
	}
	.option-copy small {
		color: var(--ink-3);
		margin-top: 0.18rem;
		font-size: 0.8rem;
	}
	.layout-options {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr));
		gap: 0.6rem;
		margin-top: 0.15rem;
	}
	.layout-option {
		display: flex;
		align-items: flex-start;
		gap: 0.7rem;
		padding: 0.8rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--paper);
		cursor: pointer;
	}
	.layout-option:has(input:checked) {
		border-color: var(--accent-rule);
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 1px var(--accent-rule);
	}
	.layout-option input {
		flex: 0 0 auto;
		margin-top: 0.1rem;
	}
	.layout-copy {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		line-height: 1.35;
	}
	.layout-copy small {
		color: var(--ink-3);
		font-size: 0.8rem;
	}
	.covers {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(10.5rem, 100%), 1fr));
		gap: 0.8rem;
		margin-top: 0.15rem;
	}
	.cover {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		position: relative;
		padding: 0.35rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--paper);
		cursor: pointer;
		transition: border-color 140ms ease, background-color 140ms ease, transform 140ms ease;
	}
	.cover:hover {
		transform: translateY(-2px);
		border-color: var(--rule-strong);
	}
	.cover input {
		position: absolute;
		z-index: 1;
		top: 0.7rem;
		left: 0.7rem;
		width: 1.2rem;
		height: 1.2rem;
	}
	.cover :global(.cover-art) {
		aspect-ratio: 16 / 9;
		width: 100%;
		border-radius: var(--radius-sm);
		box-shadow: inset 0 0 0 1px rgb(32 24 12 / 0.12);
	}
	.cover:has(input:checked) {
		border-color: var(--accent);
		background: var(--accent-soft);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.cover-label {
		padding: 0 0.3rem 0.15rem;
		font-size: 0.875rem;
		font-weight: 700;
	}
	input[type='color'] {
		width: 3.5rem;
		height: 2.75rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		padding: 0.2rem;
		cursor: pointer;
	}
	.color-field {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		max-width: 22rem;
		padding: 0.65rem 0.8rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--paper);
		font-weight: 700;
	}
	.color-control {
		display: flex;
		align-items: center;
		gap: 0.55rem;
	}
	code {
		font-family: var(--font-ui);
		font-size: 0.8125rem;
		font-weight: 400;
		color: var(--ink-2);
	}
	.save-bar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1.25rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius);
		background: color-mix(in srgb, var(--surface) 94%, transparent);
		box-shadow: 0 8px 24px rgb(39 31 20 / 0.12);
	}
	.save {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.8rem;
	}
	.save-note,
	.save-status {
		font-size: 0.84rem;
		color: var(--ink-3);
	}
	.save-status {
		color: var(--accent);
		font-weight: 700;
	}
	.save-status.error {
		color: var(--hidden);
	}
	@media (max-width: 1079px) {
		.page {
			max-width: 61rem;
		}
		.preview-jump {
			display: inline-block;
		}
		.workspace {
			grid-template-columns: minmax(0, 1fr);
		}
		.preview-rail {
			position: static;
		}
	}
	@media (max-width: 700px) {
		.sections li {
			grid-template-columns: 2.25rem minmax(0, 1fr) auto;
			gap: 0.55rem;
		}
		.title-wrap {
			grid-column: 2 / 3;
			grid-row: 2;
		}
		.moves {
			grid-column: 3;
			grid-row: 1 / 3;
		}
		.save-bar {
			align-items: stretch;
			flex-direction: column;
			gap: 0.45rem;
		}
		.save {
			justify-content: space-between;
		}
	}
	@media (max-width: 420px) {
		.save {
			align-items: stretch;
			flex-direction: column-reverse;
			gap: 0.35rem;
		}
		.save .btn {
			width: 100%;
			justify-content: center;
		}
		.save-status {
			min-height: 1.25em;
		}
	}
</style>
