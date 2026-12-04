<script lang="ts">
	import { avatarDataUri, defaultAvatarPrefs } from '#lib/avatar/generate';

	// An account's profile picture: the image from the server (generated art
	// or an upload), or, if that can't load, the account's original generated
	// art drawn right here, so an avatar is never empty.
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

	let failed = $state<string | null>(null);
	const fallback = $derived(avatarDataUri({ seed: user.id, name: user.name, prefs: defaultAvatarPrefs(user.id) }));
	const wanted = $derived(src ?? user.src ?? null);
	const shown = $derived(!wanted || failed === wanted ? fallback : wanted);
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
	onerror={() => (failed = wanted)}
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
