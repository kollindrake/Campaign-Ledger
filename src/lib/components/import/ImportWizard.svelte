<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { ImportDestination, ImportLimits } from '#lib/import/schema';
	import { adaptMapping, readMapping } from '#lib/import/mapping';
	import { STEPS, Wizard } from './wizard.svelte';
	import StepDestination from './StepDestination.svelte';
	import StepUpload from './StepUpload.svelte';
	import StepMapping from './StepMapping.svelte';
	import StepRefine from './StepRefine.svelte';
	import StepReview from './StepReview.svelte';
	import StepConfirm from './StepConfirm.svelte';
	import StepResults from './StepResults.svelte';

	// Campaign Settings → Data Management → Import Data: the seven-step import
	// wizard. Steps can be revisited in any order once reached; everything
	// stays in memory until Import Records, and the file never leaves the
	// browser (only the final records are sent).
	type Preset = { id: string; name: string; destinationKey: string; mapping: unknown; updatedAt: string };
	let {
		slug,
		destinations,
		directories,
		presets: initialPresets,
		limits,
		reuse
	}: {
		slug: string;
		destinations: ImportDestination[];
		directories: { id: string; label: string; path: string; archived: boolean }[];
		presets: Preset[];
		limits: ImportLimits;
		reuse: { id: string; fileName: string; destinationKey: string; mapping: unknown } | null;
	} = $props();

	// the page is mounted once per visit: the first values are the ones meant
	const w = new Wizard(untrack(() => slug));
	let presets = $state(untrack(() => initialPresets));
	let reached = $state(0);
	let loadError = $state('');
	let fullscreen = $state(false);
	let reusedMapping = $state<unknown>(untrack(() => reuse?.mapping ?? null));

	onMount(async () => {
		if (reuse && destinations.some((d) => d.key === reuse.destinationKey)) w.destKey = reuse.destinationKey;
		try {
			await w.loadContext();
		} catch (e) {
			loadError = (e as Error).message;
		}
	});
	onDestroy(() => w.worker?.terminate());

	// leaving with unsaved work asks first
	function beforeUnload(e: BeforeUnloadEvent) {
		if (w.records.length && w.step < 6) e.preventDefault();
	}

	// re-check whenever records, decisions or options change (in the worker)
	$effect(() => {
		void w.records;
		void JSON.stringify(w.decisions);
		void JSON.stringify(w.options);
		if (w.step >= 3 && w.step < 6) w.scheduleAnalysis();
	});

	const canNext = $derived.by(() => {
		switch (w.step) {
			case 0:
				return !!w.dest && !!w.ctx;
			case 1:
				return !!w.parsed && w.parsed.rows.length > 0 && !w.parsing;
			case 2:
				return w.missingRequired().length === 0;
			case 3:
			case 4:
				return w.records.length > 0;
			default:
				return false;
		}
	});

	const nextHint = $derived.by(() => {
		if (w.step === 0 && !w.dest) return 'Choose where the records go.';
		if (w.step === 1 && !w.parsed) return 'Choose a file to import.';
		if (w.step === 2) {
			const m = w.missingRequired();
			if (m.length) return `Map or give a default for: ${m.map((f) => f.label).join(', ')}.`;
		}
		return '';
	});

	function go(step: number) {
		if (step < 0 || step > reached || step === w.step) return;
		if (w.step === 2 && step > 2) w.buildRecords();
		w.step = step;
		if (step >= 3) w.scheduleAnalysis(0);
	}

	function next() {
		if (!canNext) return;
		if (w.step === 1 && reusedMapping && w.parsed) {
			const m = readMapping(reusedMapping);
			if (m) w.mapping = adaptMapping(m, w.parsed.columns, w.fields);
			reusedMapping = null;
		}
		if (w.step === 2) w.buildRecords();
		w.step++;
		reached = Math.max(reached, w.step);
		if (w.step >= 3) w.scheduleAnalysis(0);
		document.querySelector('.importer')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
	}

	function back() {
		if (w.step > 0 && w.step < 6) w.step--;
	}

	function onDestination(key: string) {
		if (key !== w.destKey) {
			w.destKey = key;
			// a new destination has other fields: map again (edits are kept per field)
			if (w.parsed) w.mapping = adaptMapping(w.mapping, w.parsed.columns, w.fields);
			reached = Math.min(reached, w.parsed ? 2 : 1);
		}
	}

	function done() {
		reached = 6;
		w.step = 6;
	}

	function restart() {
		location.href = `/c/${slug}/configuration/data/import`;
	}
</script>

<svelte:window onbeforeunload={beforeUnload} />

<div class="importer" class:fullscreen class:wide={w.step === 3}>
	<header class="top">
		<div class="title">
			<p class="kicker">Data Management</p>
			<h1>Import Data</h1>
		</div>
		<ol class="steps" aria-label="Import steps">
			{#each STEPS as label, i (label)}
				<li class:done={i < w.step} class:current={i === w.step}>
					<button type="button" onclick={() => go(i)} disabled={i > reached || w.step === 6 || i === 6} aria-current={i === w.step ? 'step' : undefined}>
						<span class="n">{#if i < w.step}<Icon name="check" size={12} />{:else}{i + 1}{/if}</span>
						<span class="l">{label}</span>
					</button>
				</li>
			{/each}
		</ol>
		{#if w.step === 3}
			<button type="button" class="btn small ghost fs" onclick={() => (fullscreen = !fullscreen)} aria-pressed={fullscreen} data-tip={fullscreen ? 'Leave fullscreen' : 'Edit in fullscreen'}>
				<Icon name={fullscreen ? 'minimize' : 'maximize'} size="sm" />
			</button>
		{/if}
	</header>

	{#if loadError}
		<p class="form-error" role="alert">{loadError}</p>
	{/if}

	<div class="body">
		{#if w.step === 0}
			<StepDestination {w} {destinations} {directories} {limits} onpick={onDestination} />
		{:else if w.step === 1}
			<StepUpload {w} {limits} />
		{:else if w.step === 2}
			<StepMapping {w} bind:presets />
		{:else if w.step === 3}
			<StepRefine {w} />
		{:else if w.step === 4}
			<StepReview {w} />
		{:else if w.step === 5}
			<StepConfirm {w} ondone={done} />
		{:else}
			<StepResults {w} {slug} onrestart={restart} />
		{/if}
	</div>

	{#if w.step < 6}
		<footer class="bottom">
			<button type="button" class="btn" onclick={back} disabled={w.step === 0}><Icon name="arrow-left" size="sm" /> Back</button>
			<span class="where">
				Step {w.step + 1} of {STEPS.length}: {STEPS[w.step]}
				{#if w.analyzing}<span class="checking">· checking…</span>{/if}
				{#if nextHint}<span class="hint">{nextHint}</span>{/if}
			</span>
			{#if w.step < 5}
				<button type="button" class="btn primary" onclick={next} disabled={!canNext}>Next: {STEPS[w.step + 1]} <Icon name="arrow-right" size="sm" /></button>
			{/if}
		</footer>
	{/if}
</div>

<style>
	.importer {
		--imp-error: var(--tone-rival);
		--imp-warn: color-mix(in srgb, #c98a00 78%, var(--ink));
		--imp-valid: var(--tone-ally);
		--imp-dup: var(--accent);
		--imp-excluded: var(--ink-3);
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		max-width: 72rem;
		min-height: 60vh;
	}
	.importer.wide {
		max-width: none;
	}
	.importer.fullscreen {
		position: fixed;
		inset: 0;
		z-index: 60;
		max-width: none;
		padding: 0.75rem 1rem 0;
		background: var(--paper);
		overflow: auto;
	}
	.top {
		display: flex;
		align-items: flex-end;
		gap: 1rem 1.5rem;
		flex-wrap: wrap;
	}
	h1 {
		font-size: 1.5rem;
	}
	.steps {
		display: flex;
		gap: 0.25rem;
		list-style: none;
		margin: 0;
		padding: 0;
		flex: 1;
		min-width: 0;
		overflow-x: auto;
	}
	.steps li {
		flex: 1;
		min-width: max-content;
	}
	.steps button {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		width: 100%;
		padding: 0.35rem 0.5rem 0.45rem;
		border: 0;
		border-bottom: 3px solid var(--rule);
		background: none;
		color: var(--ink-3);
		font: inherit;
		font-size: 0.8125rem;
		cursor: pointer;
		text-align: left;
	}
	.steps button:disabled {
		cursor: default;
	}
	.steps .done button {
		border-bottom-color: var(--accent-rule);
		color: var(--ink-2);
	}
	.steps .current button {
		border-bottom-color: var(--accent);
		color: var(--ink);
		font-weight: 700;
	}
	.n {
		display: inline-grid;
		place-items: center;
		width: 1.25rem;
		height: 1.25rem;
		border-radius: 50%;
		background: var(--surface-2);
		font-size: 0.7rem;
		font-weight: 700;
		flex: none;
	}
	.current .n {
		background: var(--accent);
		color: var(--on-accent, #fff);
	}
	.done .n {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.fs {
		align-self: center;
	}
	.body {
		flex: 1;
		min-width: 0;
	}
	.bottom {
		position: sticky;
		bottom: 0;
		z-index: 5;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.6rem 0;
		border-top: 1px solid var(--rule);
		background: var(--paper);
	}
	.where {
		flex: 1;
		font-size: 0.8125rem;
		color: var(--ink-3);
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.6rem;
		justify-content: center;
		text-align: center;
	}
	.hint {
		color: var(--imp-warn);
	}
	.checking {
		color: var(--ink-3);
	}
	@media (max-width: 760px) {
		.steps .l {
			display: none;
		}
		.steps .current .l {
			display: inline;
		}
		.where {
			display: none;
		}
		.bottom {
			justify-content: space-between;
		}
	}
</style>
