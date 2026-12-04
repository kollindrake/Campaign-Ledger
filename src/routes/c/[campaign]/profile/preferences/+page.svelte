<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
</script>

<svelte:head><title>Preferences · Your account</title></svelte:head>

{#if form?.saved}<p class="flash" role="status">{form.saved}</p>{/if}

<section class="panel" aria-labelledby="p-h">
	<h2 id="p-h">Signing in</h2>
	<form method="POST" class="ledger-form prefs" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<label class="check">
			<input type="checkbox" name="staySignedIn" checked={data.prefs.staySignedIn} />
			<span><strong>Stay signed in after closing the browser</strong><br /><span class="muted">Off: you're signed out when the browser closes. Use this on shared computers.</span></span>
		</label>
		<label class="check">
			<input type="checkbox" name="signInAlerts" checked={data.prefs.signInAlerts} />
			<span><strong>Tell me about failed sign-in attempts</strong><br /><span class="muted">After you sign in, a notice says how many wrong passwords or codes were tried on your account since your last sign-in.</span></span>
		</label>
		<div><button class="btn primary">Save preferences</button></div>
	</form>
</section>

<style>
	.prefs {
		display: grid;
		gap: 1rem;
	}
	.check {
		display: flex;
		gap: 0.6rem;
		align-items: flex-start;
		font-weight: normal;
	}
	.check input {
		margin-top: 0.3rem;
	}
</style>
