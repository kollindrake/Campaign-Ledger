<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	let { data, form } = $props();
</script>

<svelte:head><title>Permissions · Campaign Settings · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">User Management</p>
	<h1>Permissions</h1>
	<p class="lede">
		What each role may do. Everyone's role is set under <a href="/c/{data.campaign.slug}/configuration/users/accounts">Accounts</a>, and every
		page and action checks it on the server. Players always see only what's shared with players, plus their own character.
	</p>

	<div class="table-wrap">
		<table>
			<thead>
				<tr>
					<th scope="col">Permission</th>
					{#each data.roles as r (r.id)}
						<th scope="col" class="role">{r.label}<span class="count">{r.count} {r.count === 1 ? 'account' : 'accounts'}</span></th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each data.capabilities as c (c.id)}
					<tr>
						<th scope="row"><strong>{c.label}</strong><span class="detail">{c.detail}</span></th>
						{#each data.roles as r (r.id)}
							<td class="mark">
								{#if r.grants.includes(c.id)}
									<span class="yes"><Icon name="check" size="md" label="Allowed for {r.label}" /></span>
								{:else}
									<span class="no" aria-label="Not allowed for {r.label}">–</span>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<section class="card maps" aria-labelledby="maps-h">
		<h2 id="maps-h"><Icon name="map" size="md" /> Maps</h2>
		<form method="POST" action="?/maps" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<label class="check">
				<input type="checkbox" name="assistantsManage" checked={data.maps.assistantsManage} disabled={!data.maps.canChange} />
				Assistant Game Masters can create, edit and delete maps and markers
			</label>
			<p class="hint">Game Masters always can. Players only view the maps and markers shared with them.</p>
			{#if data.maps.canChange}<button class="btn small primary">Save</button>{/if}
			{#if form?.mapsSaved}<span class="saved" role="status">Saved.</span>{/if}
		</form>
	</section>

	<aside class="card soon">
		<h2>Finer permissions are coming</h2>
		<p>
			Per-account grants, directory and page permissions, and character assignments arrive with the permission engine on the roadmap. Until then the three
			roles above decide everything.
		</p>
	</aside>
</div>

<style>
	.page {
		max-width: 64rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.lede {
		max-width: 46rem;
		color: var(--ink-2);
		margin: 0;
	}
	.table-wrap {
		overflow-x: auto;
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.9rem;
	}
	th,
	td {
		padding: 0.65rem 0.8rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		text-align: left;
		vertical-align: top;
	}
	tbody tr:last-child > * {
		border-bottom: 0;
	}
	thead th {
		font-size: 0.8rem;
		color: var(--ink-2);
	}
	.role {
		text-align: center;
		min-width: 7.5rem;
	}
	.count,
	.detail {
		display: block;
		font-weight: 400;
		color: var(--ink-3);
		font-size: 0.8rem;
	}
	tbody th {
		font-weight: 400;
		min-width: 14rem;
	}
	.mark {
		text-align: center;
		vertical-align: middle;
	}
	.yes {
		color: var(--accent);
		display: inline-grid;
	}
	.no {
		color: var(--ink-3);
	}
	.maps {
		padding: 0.9rem 1rem;
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
		max-width: 46rem;
	}
	.maps h2 {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 1.05rem;
		margin: 0 0 0.5rem;
	}
	.maps form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.9rem;
	}
	.check {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-basis: 100%;
	}
	.hint {
		flex-basis: 100%;
		margin: 0;
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	.saved {
		color: var(--accent);
		font-weight: 700;
		font-size: 0.875rem;
	}
	.soon {
		padding: 0.9rem 1rem;
		border: var(--border-w, 1px) dashed var(--rule-strong);
		border-radius: var(--radius);
		max-width: 46rem;
	}
	.soon h2 {
		font-size: 1.05rem;
		margin: 0 0 0.3rem;
	}
	.soon p {
		margin: 0;
		color: var(--ink-2);
		font-size: 0.9rem;
	}
</style>
