<script lang="ts">
	import type { SceneArt, ThemeSidebar } from '#lib/types';
	import Icon from './Icon.svelte';
	import SidebarCover from './SidebarCover.svelte';

	// The card at the top of the sidebar: campaign name and last update over the
	// cover, with the collapse button. Appearance → Branding draws the same card
	// as the sidebar cover's preview, so the crop there is the real one.
	let {
		name,
		updatedLabel,
		href,
		art,
		cover,
		slug,
		collapsed = false,
		onToggle,
		preview = false,
		failed = $bindable(false)
	}: {
		name: string;
		updatedLabel: string;
		href: string;
		art: SceneArt;
		cover: ThemeSidebar;
		slug: string;
		collapsed?: boolean;
		onToggle?: () => void;
		/** a picture of the card: nothing in it can be used */
		preview?: boolean;
		failed?: boolean;
	} = $props();
</script>

<div class="identity" class:collapsed class:photo={cover.image && !failed} inert={preview}>
	<SidebarCover {art} {cover} {slug} bind:failed />
	<div class="identity-text">
		<a class="campaign-name" {href}>{name}</a>
		<span class="updated">Updated {updatedLabel}</span>
	</div>
	<button
		type="button"
		class="on-cover"
		onclick={onToggle}
		aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
		aria-expanded={!collapsed}
		aria-controls={preview ? undefined : 'desktop-nav'}
		title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
	>
		<Icon name="panel-left" size="nav" />
	</button>
</div>

<style>
	.identity {
		position: relative;
		border-radius: var(--radius);
		overflow: hidden;
		min-height: 7.5rem;
		display: flex;
		align-items: flex-end;
		box-shadow: var(--shadow);
	}
	.identity::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(to top, rgb(10 8 6 / 0.88), rgb(10 8 6 / 0.12) 72%);
	}
	.identity-text {
		position: relative;
		z-index: 1;
		padding: 2.5rem 0.85rem 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		width: 100%;
		color: #fff;
		min-width: 0;
	}
	/* an uploaded picture can be any colour, white included: the shade reaches the top line of the name, however many lines it takes */
	.photo .identity-text {
		background: linear-gradient(to top, rgb(10 8 6 / 0.15), rgb(10 8 6 / 0.52) calc(100% - 2.5rem), transparent);
	}
	.campaign-name {
		font-family: var(--font-display);
		font-size: 1.25rem;
		font-weight: 600;
		line-height: 1.15;
		color: #fff;
		text-decoration: none;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.campaign-name:hover {
		text-decoration: underline;
	}
	.campaign-name:focus-visible {
		outline-color: #fff;
	}
	.updated {
		font-size: 0.78rem;
		opacity: 0.9;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.on-cover {
		position: absolute;
		z-index: 2;
		top: 0.5rem;
		right: 0.5rem;
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: var(--radius-sm);
		border: 1px solid rgb(255 255 255 / 0.25);
		background: rgb(15 12 8 / 0.55);
		color: #fff;
		cursor: pointer;
	}
	.photo .on-cover {
		background: rgb(15 12 8 / 0.7);
	}
	.on-cover:hover,
	.photo .on-cover:hover {
		background: rgb(15 12 8 / 0.8);
	}
	.on-cover:focus-visible {
		outline-color: #fff;
	}
	/* the collapsed desktop rail: a square that is all button */
	.collapsed {
		width: 3rem;
		min-height: 3rem;
		height: 3rem;
	}
	.collapsed .identity-text {
		display: none;
	}
	.collapsed .on-cover {
		inset: 0;
		width: 100%;
		height: 100%;
		background: rgb(15 12 8 / 0.35);
	}
	.collapsed.photo .on-cover {
		background: rgb(15 12 8 / 0.5);
	}
	.collapsed .on-cover:hover {
		background: rgb(15 12 8 / 0.8);
	}
</style>
