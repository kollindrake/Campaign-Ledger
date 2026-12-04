<script lang="ts">
	// Recovery codes, shown once: copy, download as a text file, or print.
	let { codes, campaign }: { codes: string[]; campaign: string } = $props();
	let copied = $state(false);
	const text = $derived(
		`${campaign} recovery codes\nEach code signs you in once if you can't use your authenticator app.\nMade ${new Date().toLocaleString()}\n\n${codes.join('\n')}\n`
	);

	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 2500);
		} catch {
			copied = false;
		}
	}
	function download() {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
		a.download = 'recovery-codes.txt';
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}
</script>

<div class="recovery">
	<p>Keep these somewhere safe, such as your password manager. Each one works once, in place of a code from your app. <strong>They won't be shown again.</strong></p>
	<ol class="codes" aria-label="Recovery codes">
		{#each codes as c (c)}<li><code>{c}</code></li>{/each}
	</ol>
	<div class="tools">
		<button type="button" class="btn" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
		<button type="button" class="btn" onclick={download}>Download</button>
		<button type="button" class="btn ghost" onclick={() => print()}>Print</button>
	</div>
</div>

<style>
	.recovery {
		display: grid;
		gap: 0.75rem;
	}
	.recovery p {
		margin: 0;
	}
	.codes {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.35rem 1rem;
		margin: 0;
		padding: 0.75rem 1rem 0.75rem 2rem;
		border: 1px solid var(--rule, #ccc);
		border-radius: 10px;
		font-size: 0.95rem;
	}
	.codes code {
		letter-spacing: 0.03em;
		user-select: all;
	}
	.tools {
		display: flex;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	@media (max-width: 420px) {
		.codes {
			grid-template-columns: 1fr;
		}
	}
</style>
