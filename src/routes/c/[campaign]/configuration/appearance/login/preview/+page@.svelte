<script lang="ts">
	import { onMount } from 'svelte';
	import AuthPage from '#lib/components/auth/AuthPage.svelte';
	import LoginScene from '#lib/components/auth/LoginScene.svelte';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import { defaultLoginAppearance, normalizeLoginAppearance, type LoginLook } from '#lib/login-look';

	let { data } = $props();
	const initial = (): LoginLook => ({ appearance: defaultLoginAppearance(), imageUrl: null, logoUrl: null, name: data.name });
	let look = $state<LoginLook>(initial());
	let ready = $state(false);

	// Only URLs the builder can show are accepted: same-origin paths and generated cover art.
	const safeUrl = (u: unknown) => (typeof u === 'string' && (/^\/c\/[^/]+\/theme-assets\/[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/.test(u) || u.startsWith('data:image/svg+xml;')) ? u : null);

	onMount(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.origin !== location.origin || e.source !== window.parent || e.data?.type !== 'ledger-scene-preview') return;
			const l = e.data.look ?? {};
			look = { appearance: normalizeLoginAppearance(l.appearance), imageUrl: safeUrl(l.imageUrl), logoUrl: safeUrl(l.logoUrl), name: data.name };
			ready = true;
		};
		window.addEventListener('message', onMessage);
		window.parent?.postMessage({ type: 'ledger-scene-preview-ready' }, location.origin);
		return () => window.removeEventListener('message', onMessage);
	});
</script>

<svelte:head><meta name="robots" content="noindex" /></svelte:head>

<div class="preview-root" class:ready inert>
	<AuthPage title="Sign in preview" campaign={data.name} front>
		<LoginScene {look} preview>
			<!-- A picture of the form: no <form>, no field names, and the whole page is inert. -->
			<div class="signin">
				<div class="field">
					<label for="pv-login">Username or email</label>
					<input id="pv-login" readonly tabindex="-1" autocomplete="off" />
				</div>
				<div class="field">
					<label for="pv-password">Password</label>
					<PasswordInput id="pv-password" name="" required={false} />
				</div>
				<button type="button" class="btn primary submit" tabindex="-1">Sign in</button>
			</div>
		</LoginScene>
	</AuthPage>
</div>

<style>
	.preview-root {
		visibility: hidden;
	}
	.preview-root.ready {
		visibility: visible;
	}
</style>
