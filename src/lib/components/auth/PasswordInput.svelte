<script lang="ts">
	// A password field with a Show/Hide button. Keeps the name and
	// autocomplete attributes password managers look for, and allows pasting.
	let {
		id,
		name,
		autocomplete = 'current-password',
		required = true,
		minlength,
		invalid = false,
		describedby,
		autofocus = false
	}: {
		id: string;
		name: string;
		autocomplete?: 'current-password' | 'new-password';
		required?: boolean;
		minlength?: number;
		invalid?: boolean;
		describedby?: string;
		autofocus?: boolean;
	} = $props();
	let shown = $state(false);
</script>

<span class="pw">
	<!-- svelte-ignore a11y_autofocus -->
	<input
		{id}
		{name}
		type={shown ? 'text' : 'password'}
		{autocomplete}
		{required}
		{minlength}
		maxlength="256"
		autocapitalize="none"
		spellcheck="false"
		{autofocus}
		aria-invalid={invalid}
		aria-describedby={describedby}
	/>
	<button type="button" class="toggle" aria-controls={id} aria-pressed={shown} onclick={() => (shown = !shown)}>{shown ? 'Hide' : 'Show'}</button>
</span>

<style>
	.pw {
		position: relative;
		display: flex;
	}
	.pw input {
		flex: 1;
		min-width: 0;
		padding-right: 4.2rem;
	}
	.toggle {
		position: absolute;
		right: 0.3rem;
		top: 50%;
		transform: translateY(-50%);
		border: 0;
		background: transparent;
		color: var(--accent-l, #2a6f97);
		font: inherit;
		font-size: 0.85rem;
		font-weight: 600;
		padding: 0.25rem 0.5rem;
		border-radius: 6px;
		cursor: pointer;
	}
	.toggle:focus-visible {
		outline: 2px solid var(--accent-l, #2a6f97);
	}
</style>
