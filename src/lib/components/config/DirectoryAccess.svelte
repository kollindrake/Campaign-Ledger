<script lang="ts" module>
	export interface DirectoryAccessRow {
		id: string;
		name: string;
		depth: number;
		archived: boolean;
		follows: string | null;
		allowed: boolean;
		result: string;
		reason: string;
		allow: string[];
		deny: string[];
	}
</script>

<script lang="ts">
	// Every directory with whether a member (or a role) can view it and why,
	// linking to its Permissions in Directory Manager. The server works it out
	// (#lib/server/auth/member-access) and leaves out directories the viewer
	// can't open.
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';

	let {
		rows,
		slug,
		focus,
		who,
		editable = true,
		clear
	}: {
		rows: DirectoryAccessRow[];
		slug: string;
		/** the query that shows this member or role first: "member=id" or "role=id" */
		focus: string;
		who: string;
		editable?: boolean;
		/** a Clear button for a row with settings of its own */
		clear?: Snippet<[DirectoryAccessRow]>;
	} = $props();
</script>

{#if rows.length}
	<ul class="dirs">
		{#each rows as d (d.id)}
			{@const set = d.allow.length + d.deny.length > 0}
			<li style:--depth={d.depth} class:set>
				<div class="d-text">
					<span class="d-name"><Icon name="folder" size="sm" /> {d.name}{#if d.archived}<span class="chip">Archived</span>{/if}</span>
					<span class="result" class:yes={d.allowed}><Icon name={d.allowed ? 'check' : 'x'} size="sm" /> {d.result} <span class="why">— {d.reason}</span></span>
					{#if d.follows}<span class="hint"><Icon name="link" size="sm" /> Synced: uses the permissions of {d.follows}</span>{/if}
					{#if set}<span class="hint">Set here for {who}: {[d.allow.length ? `allow ${d.allow.join(', ')}` : '', d.deny.length ? `deny ${d.deny.join(', ')}` : ''].filter(Boolean).join('; ')}</span>{/if}
				</div>
				<div class="d-act">
					{#if set && clear}{@render clear(d)}{/if}
					<a class="btn small" href="/c/{slug}/configuration/structure/directories/{d.id}?{focus}#perm-h" aria-label="{editable ? 'Set permissions' : 'View permissions'} for {who} in {d.name}">{editable ? 'Set here' : 'View'}</a>
				</div>
			</li>
		{/each}
	</ul>
{:else}
	<p class="hint">There are no directories you can open yet.</p>
{/if}

<style>
	.dirs {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 1rem;
		padding: 0.5rem 0 0.5rem calc(min(var(--depth), 5) * 1.1rem + 0.7rem);
		border-top: 1px solid var(--rule);
	}
	li.set {
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.d-text {
		flex: 1 1 14rem;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}
	.d-name {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.d-act {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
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
	.result :global(svg),
	.hint :global(svg) {
		display: inline-block;
		vertical-align: -0.15em;
	}
	.result.yes {
		color: var(--tone-ally);
	}
	.why {
		font-weight: 400;
	}
</style>
