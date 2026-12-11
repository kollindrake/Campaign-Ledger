<script lang="ts">
	import StatusBanner from '#lib/components/StatusBanner.svelte';

	let { data } = $props();
	let dismissedLeftNotice = $state<string | null>(null);
	const leftCampaignNotice = $derived(
		data.leftCampaign && data.leftCampaign !== dismissedLeftNotice ? data.leftCampaign : null
	);
</script>

<svelte:head><title>Campaign Ledger</title></svelte:head>

<main class="empty-home">
	<div class="stack">
		{#if leftCampaignNotice}
			<StatusBanner
				message={`You left ${leftCampaignNotice}.`}
				onDismiss={() => (dismissedLeftNotice = leftCampaignNotice)}
			/>
		{/if}
		<div class="card panel">
			<p class="kicker">Signed in as {data.viewer.name}</p>
			<h1>No campaigns yet</h1>
			<p class="lead">You aren’t a member of a campaign yet. Ask your game master for a campaign invite link to join their table.</p>
			<form method="POST" action="/logout" class="actions">
				<button class="btn">Sign out</button>
			</form>
		</div>
	</div>
</main>

<style>
	.empty-home {
		min-height: 100svh;
		display: grid;
		place-items: center;
		padding: 1.5rem 1rem;
	}
	.stack {
		width: 100%;
		max-width: 30rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.card {
		width: 100%;
		padding: 1.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	h1 {
		font-size: 1.9rem;
	}
	.lead {
		color: var(--ink-2);
	}
	.actions {
		margin-top: 0.5rem;
	}
</style>
