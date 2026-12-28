<script lang="ts" module>
	export type Choice = 'allow' | 'inherit' | 'deny';
</script>

<script lang="ts">
	// Deny, Inherit or Allow for one permission, as a row of three. Used by a
	// directory's permissions and by a member's campaign-wide ones. A disabled
	// choice still sends what is stored, so saving the rest doesn't clear it.
	import type { Permission } from '#lib/permissions';
	import Icon from '#lib/components/Icon.svelte';

	let {
		id,
		value = $bindable(),
		labelledby,
		disabled = false,
		title
	}: { id: Permission; value: Choice; labelledby: string; disabled?: boolean; title?: string } = $props();

	const CHOICES: [Choice, string][] = [
		['deny', 'Deny'],
		['inherit', 'Inherit'],
		['allow', 'Allow']
	];
</script>

<div class="tri" role="radiogroup" aria-labelledby={labelledby} {title}>
	{#each CHOICES as [v, label] (v)}
		<label class={v}>
			<input type="radio" name="p-{id}" value={v} bind:group={value} {disabled} />
			<Icon name={v === 'allow' ? 'check' : v === 'deny' ? 'x' : 'minus'} size="sm" /><span>{label}</span>
		</label>
	{/each}
</div>
{#if disabled && value !== 'inherit'}<input type="hidden" name="p-{id}" {value} />{/if}

<style>
	.tri {
		display: inline-flex;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
	}
	.tri label {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-height: 2.25rem;
		padding: 0.2rem 0.65rem;
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--ink-2);
		cursor: pointer;
	}
	.tri label + label {
		border-left: 1px solid var(--rule-strong);
	}
	.tri input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: inherit;
	}
	.tri label:has(input:checked) {
		background: var(--surface-3);
		color: var(--ink);
		box-shadow: inset 0 -3px 0 var(--ink-3);
	}
	.tri .allow:has(input:checked) {
		color: var(--tone-ally);
		box-shadow: inset 0 -3px 0 var(--tone-ally);
	}
	.tri .deny:has(input:checked) {
		color: var(--hidden);
		box-shadow: inset 0 -3px 0 var(--hidden);
	}
	.tri label:has(input:disabled) {
		cursor: not-allowed;
	}
	.tri label:has(input:disabled):not(:has(input:checked)) {
		opacity: 0.5;
	}
	.tri label:has(input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
		z-index: 1;
	}
</style>
