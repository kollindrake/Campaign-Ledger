<script lang="ts">
	import Icon from '../Icon.svelte';

	// A larger view of a picture in a native modal <dialog>: Escape, the close
	// button or a click outside the image closes it. The full original loads
	// only once the view opens.
	let {
		open,
		src,
		alt,
		caption = '',
		credit = '',
		source = '',
		onClose
	}: { open: boolean; src: string; alt: string; caption?: string; credit?: string; source?: string; onClose: () => void } = $props();
	let el: HTMLDialogElement;

	$effect(() => {
		if (open && !el.open) el.showModal();
		else if (!open && el.open) el.close();
	});
</script>

<dialog bind:this={el} class="ledger-lightbox lightbox" aria-label={alt} onclose={onClose} onclick={(e) => (e.target === el || (e.target as HTMLElement).classList.contains('stage')) && el.close()}>
	{#if open}
		<button class="x" type="button" aria-label="Close" onclick={() => el.close()}><Icon name="x" size="nav" /></button>
		<div class="stage"><img {src} {alt} /></div>
		{#if caption || credit || source}
			<p class="cap">
				{#if caption}<span>{caption}</span>{/if}
				{#if credit || source}<span class="credit">{#if credit}Art by {credit}{/if}{#if source}{credit ? ' · ' : ''}<a href={source} target="_blank" rel="noopener noreferrer nofollow">Source</a>{/if}</span>{/if}
			</p>
		{/if}
	{/if}
</dialog>

<style>
	.lightbox {
		width: 100vw;
		height: 100vh;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: #fff;
		display: none;
	}
	.lightbox[open] {
		display: flex;
		flex-direction: column;
	}
	.lightbox::backdrop {
		background: rgb(8 6 4 / 0.86);
	}
	.stage {
		flex: 1;
		min-height: 0;
		display: grid;
		place-items: center;
		padding: 3.5rem 1rem 1rem;
		cursor: zoom-out;
	}
	img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		cursor: default;
	}
	.cap {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.2rem;
		padding: 0 1rem 1.25rem;
		text-align: center;
		font-size: 0.95rem;
	}
	.credit {
		font-size: 0.85rem;
		opacity: 0.85;
	}
	.cap a {
		color: #fff;
	}
	.x {
		position: fixed;
		top: 0.75rem;
		right: 0.75rem;
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		border: 0;
		border-radius: 50%;
		background: rgb(255 255 255 / 0.14);
		color: #fff;
		cursor: pointer;
	}
	.x:hover,
	.x:focus-visible {
		background: rgb(255 255 255 / 0.28);
		outline: 2px solid #fff;
	}
</style>
