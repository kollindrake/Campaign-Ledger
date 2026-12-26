<script lang="ts">
	import { page } from '$app/state';
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';

	// Account controls. Rendered outside the campaign theme scope, so a
	// campaign's colours, fonts and custom CSS can never hide or restyle them.
	let {
		viewer,
		staff,
		mode,
		base,
		compact = false
	}: {
		viewer: { id: string; name: string; username: string; roleLabel: string; src: string };
		/** may preview the campaign as a member without staff permissions */
		staff: boolean;
		mode: 'manage' | 'player';
		base: string;
		compact?: boolean;
	} = $props();
	const previewing = $derived(mode === 'player' && staff);
</script>

<div class="account" class:compact>
	{#if !compact}<p class="kicker">Signed in</p>{/if}
	<a class="profile" href="{base}/profile" aria-current={page.url.pathname === `${base}/profile` ? 'page' : undefined} title="Your profile">
		<UserAvatar user={viewer} size={compact ? 32 : 40} decorative />
		<span class="id">
			<span class="who"><strong>{viewer.name}</strong> <span class="handle">@{viewer.username}</span></span>
			<span class="note">{viewer.roleLabel}</span>
		</span>
	</a>
	<div class="row">
		{#if staff}
			<form method="POST" action="{base}/mode">
				<input type="hidden" name="mode" value={previewing ? 'manage' : 'player'} />
				<input type="hidden" name="back" value={page.url.pathname} />
				<button class="btn small" aria-pressed={previewing}>{previewing ? 'Exit player preview' : 'Preview as player'}</button>
			</form>
		{/if}
		<form method="POST" action="/logout">
			<button class="btn small ghost">Sign out</button>
		</form>
	</div>
</div>

<style>
	/* Sits in the campaign theme scope, under the sidebar: same background. */
	.account {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.75rem 0.9rem 0.9rem;
		border-top: 1px solid var(--rule);
		background: var(--sidebar-bg, var(--paper));
		color: var(--ink);
		font-family: var(--font-ui);
		font-size: 1rem;
		line-height: 1.5;
	}
	.compact {
		padding: 0.3rem 0.65rem 0.55rem;
	}
	.compact .row .btn {
		min-height: 2.75rem;
	}
	.profile {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin: 0 -0.35rem;
		padding: 0.3rem 0.35rem;
		border-radius: 8px;
		color: inherit;
		text-decoration: none;
	}
	.profile:hover,
	.profile[aria-current='page'] {
		background: color-mix(in srgb, var(--ink) 7%, transparent);
	}
	.profile:hover strong {
		text-decoration: underline;
	}
	.id {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.who {
		overflow-wrap: anywhere;
	}
	.handle {
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	.note {
		display: block;
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-top: 0.35rem;
	}
</style>
