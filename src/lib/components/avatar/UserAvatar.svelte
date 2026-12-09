<script lang="ts">
	// An account's profile picture: the image from the server (its uploaded
	// picture, or its DiceBear planet seeded by its username). If an upload
	// can't load, the account's planet is shown instead; if that fails too,
	// the plain round placeholder stays, so an avatar is never a broken image.
	// Account avatars only; character portraits are #lib/components/Art.
	let {
		user,
		size = 32,
		src = null,
		decorative = false,
		shape = 'circle'
	}: {
		user: { id: string; name: string; src?: string | null };
		size?: number;
		/** overrides user.src, e.g. a live preview */
		src?: string | null;
		/** true when the name is printed right next to it */
		decorative?: boolean;
		shape?: 'circle' | 'rounded';
	} = $props();

	// an empty transparent pixel: the CSS background shows through
	const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
	let failed = $state<string[]>([]);
	const planet = $derived(`/avatars/u/${encodeURIComponent(user.id)}.svg`);
	const wanted = $derived(src ?? user.src ?? planet);
	const shown = $derived([wanted, planet].find((s) => !failed.includes(s)) ?? BLANK);
</script>

<img
	class="user-avatar {shape}"
	src={shown}
	alt={decorative ? '' : user.name}
	title={decorative ? undefined : user.name}
	width={size}
	height={size}
	style="--avatar-size:{size}px"
	loading="lazy"
	decoding="async"
	draggable="false"
	onerror={() => {
		if (shown !== BLANK) failed = [...failed, shown];
	}}
/>

<style>
	.user-avatar {
		display: inline-block;
		flex: none;
		width: var(--avatar-size);
		height: var(--avatar-size);
		object-fit: cover;
		vertical-align: middle;
		background: var(--rule, #ddd);
		box-shadow: 0 0 0 1px color-mix(in srgb, currentColor 14%, transparent);
	}
	.circle {
		border-radius: 50%;
	}
	.rounded {
		border-radius: 22%;
	}
</style>
