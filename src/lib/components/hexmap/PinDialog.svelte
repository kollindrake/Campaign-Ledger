<script lang="ts">
	import type { MapEditor } from '#lib/hexmap/editor.svelte';
	import { BORDER_COLORS, PIN_SHAPES, pinMarkup } from '#lib/hexmap/tiles';
	import type { PinShape } from '#lib/types';
	import Icon from '../Icon.svelte';
	import type { EntryInfo } from './MapCanvas.svelte';

	let { ed, entries, onSaved }: { ed: MapEditor; entries: EntryInfo[]; onSaved?: (saved: { isNew: boolean; entryId: string | null }) => void } = $props();

	let dialog: HTMLDialogElement;
	let pinId = $state<string | null>(null);
	let at = { x: 0, y: 0 };
	let label = $state('');
	let shape = $state<PinShape>('pin');
	let color = $state('#d23c3c');
	let size = $state(1);
	let entryId = $state('');

	export function open(id: string | null, point?: { x: number; y: number }, defaultEntryId?: string | null) {
		const pin = id ? ed.map.pins.find((p) => p.id === id) : undefined;
		const preset = !pin && defaultEntryId ? entries.find((e) => e.id === defaultEntryId) : undefined;
		pinId = pin?.id ?? null;
		at = point ?? { x: pin?.x ?? 0, y: pin?.y ?? 0 };
		label = pin?.label ?? preset?.name ?? '';
		shape = pin?.shape ?? 'pin';
		color = pin?.color ?? '#d23c3c';
		size = pin?.size ?? 1;
		entryId = pin?.entryId ?? preset?.id ?? '';
		dialog.showModal();
	}

	const byKind = $derived.by(() => {
		const m = new Map<string, EntryInfo[]>();
		for (const e of entries) m.set(e.kindLabel, [...(m.get(e.kindLabel) ?? []), e]);
		return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
	});
	const linked = $derived(entries.find((e) => e.id === entryId));

	function save(e: SubmitEvent) {
		e.preventDefault();
		const isNew = !pinId;
		const data = { label: label.trim().slice(0, 80), shape, color, size, entryId: entryId || null };
		if (pinId) ed.updatePin(pinId, data);
		else ed.addPin({ id: `pin-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, x: at.x, y: at.y, ...data });
		dialog.close();
		onSaved?.({ isNew, entryId: data.entryId });
	}
</script>

<dialog bind:this={dialog} class="map-dialog" aria-labelledby="pin-title">
	<header>
		<h2 id="pin-title">{pinId ? 'Edit pin' : 'New pin'}</h2>
		<button class="x" onclick={() => dialog.close()} aria-label="Close"><Icon name="close" /></button>
	</header>
	<form onsubmit={save} class="pin-form">
		<label class="f">
			<span>Linked entry</span>
			<select
				bind:value={entryId}
				onchange={() => {
					if (!label.trim() && linked) label = linked.name;
				}}
			>
				<option value="">No link</option>
				{#each byKind as [kind, list] (kind)}
					<optgroup label={kind}>
						{#each list as e (e.id)}<option value={e.id}>{e.name}{e.visibility === 'gm' ? ' (GM only)' : ''}</option>{/each}
					</optgroup>
				{/each}
			</select>
			{#if linked?.visibility === 'gm'}<small class="warn">Players will not see this pin while the entry is GM only.</small>{/if}
		</label>
		<label class="f"><span>Label</span><input type="text" bind:value={label} maxlength="80" placeholder={linked?.name ?? 'Optional'} /></label>
		<fieldset class="f">
			<legend>Shape</legend>
			<div class="shapes">
				{#each PIN_SHAPES as s (s.shape)}
					<label class="shape" class:on={shape === s.shape} title={s.label}>
						<input type="radio" bind:group={shape} value={s.shape} class="sr" />
						<svg viewBox="0 0 40 40" width="30" height="30" aria-hidden="true">{@html pinMarkup(s.shape, color)}</svg>
						<span class="sr">{s.label}</span>
					</label>
				{/each}
			</div>
		</fieldset>
		<fieldset class="f">
			<legend>Colour</legend>
			<div class="pin-colors">
				{#each BORDER_COLORS as c (c.color)}
					<button type="button" class="dot" class:on={color === c.color} style="--c:{c.color}" aria-label={c.name} aria-pressed={color === c.color} onclick={() => (color = c.color)}></button>
				{/each}
				<input type="color" bind:value={color} aria-label="Custom colour" />
			</div>
		</fieldset>
		<label class="f"><span>Size ({Math.round(size * 100)}%)</span><input type="range" min="0.6" max="2" step="0.1" bind:value={size} /></label>
		<div class="actions">
			{#if pinId}
				<button
					type="button"
					class="btn ghost danger"
					onclick={() => {
						ed.removePin(pinId!);
						dialog.close();
					}}><Icon name="trash" size={16} /> Delete</button
				>
			{/if}
			<span class="spacer"></span>
			<button type="button" class="btn ghost" onclick={() => dialog.close()}>Cancel</button>
			<button class="btn primary">{pinId ? 'Save pin' : 'Add pin'}</button>
		</div>
	</form>
</dialog>

<style>
	.pin-form {
		display: grid;
		gap: 0.7rem;
	}
	.shapes,
	.pin-colors {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		align-items: center;
	}
	.shape {
		display: grid;
		place-items: center;
		width: 2.6rem;
		height: 2.6rem;
		border: 2px solid var(--rule);
		border-radius: 6px;
		cursor: pointer;
		background: var(--paper);
	}
	.shape.on {
		border-color: #1f8a2e;
	}
	.shape:focus-within {
		outline: 2px solid var(--focus);
	}
	.dot {
		width: 1.8rem;
		height: 1.8rem;
		border-radius: 50%;
		border: 2px solid var(--rule-strong);
		background: var(--c);
		cursor: pointer;
	}
	.dot.on {
		border: 3px solid #1f8a2e;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	.warn {
		color: var(--hidden);
	}
	.spacer {
		flex: 1;
	}
	.danger {
		color: var(--hidden);
	}
</style>
