<script lang="ts">
	import { tick } from 'svelte';
	import { MAX_CELLS, STARTERS, infoboxToMarkdown, type Infobox, type InfoboxItem } from '#lib/infobox';
	import type { RichBlock } from '#lib/types';
	import { uploadImage } from '../builder/upload';
	import Icon from '../Icon.svelte';
	import MentionInput, { type Mentionable } from '../MentionInput.svelte';
	import Modal from '../relations/Modal.svelte';
	import RichText from '../RichText.svelte';

	// The form behind the Markdown editor's Infobox button. It edits a copy and
	// hands it back on save; the editor writes it into the text (#lib/infobox).
	// It sits inside the entry's own form, so none of its fields carry a name
	// and Enter never submits.
	let {
		box,
		subject,
		entries,
		uploadAction,
		render,
		assetBase,
		onSave,
		onRemove,
		onAnother,
		onClose
	}: {
		/** the infobox to edit, or null for a new one */
		box: Infobox | null;
		subject: string;
		entries: Mentionable[];
		uploadAction: string | null;
		render: (markdown: string) => RichBlock[];
		assetBase: string;
		onSave: (box: Infobox) => void;
		onRemove: () => void;
		onAnother: () => void;
		onClose: () => void;
	} = $props();

	const uid = $props.id();
	// each part keeps an id, so moving one moves its fields too
	let next = 0;
	const part = (item: InfoboxItem) => ({ id: next++, item });
	type Part = ReturnType<typeof part>;

	// svelte-ignore state_referenced_locally
	const fresh = !box;
	// svelte-ignore state_referenced_locally
	let title = $state(box ? box.title : subject);
	// svelte-ignore state_referenced_locally
	let side = $state<'right' | 'left' | 'full'>(box?.side ?? 'right');
	// svelte-ignore state_referenced_locally
	let fold = $state<'none' | 'open' | 'closed'>(box?.fold ?? 'none');
	// svelte-ignore state_referenced_locally
	let parts = $state<Part[]>((box?.items ?? STARTERS.facts()).map(part));
	let style = $state<'facts' | 'links'>('facts');
	let status = $state('');
	let failed = $state(false);
	let uploading = $state(false);
	let list = $state<HTMLOListElement>();
	let fileInput = $state<HTMLInputElement>();

	const current = $derived<Infobox>({
		title,
		...(side === 'right' ? {} : { side }),
		...(fold === 'none' ? {} : { fold }),
		items: parts.map((p) => p.item)
	});
	const source = $derived(infoboxToMarkdown(current));
	const empty = $derived(source.split('\n').length <= 2);

	/** Has anything been typed in the parts? Switching the starting style then keeps them. */
	const untouched = $derived(empty);
	function start(s: 'facts' | 'links') {
		style = s;
		if (untouched) parts = STARTERS[s]().map(part);
	}

	async function add(item: InfoboxItem, at = parts.length) {
		const p = part(item);
		parts.splice(at, 0, p);
		await tick();
		const el = list?.querySelector<HTMLElement>(`[data-part="${p.id}"]`);
		el?.querySelector<HTMLElement>('input, textarea')?.focus();
		el?.scrollIntoView({ block: 'nearest' });
	}
	const like = (it: InfoboxItem): InfoboxItem =>
		it.type === 'row' ? { type: 'row', cells: it.cells.map(() => '') } : it.type === 'section' ? { type: 'section', title: '', fold: it.fold } : it.type === 'band' ? { type: 'band', text: '' } : { type: 'line', text: '' };
	function move(i: number, by: -1 | 1) {
		const [p] = parts.splice(i, 1);
		parts.splice(i + by, 0, p);
		status = `Moved to ${i + by + 1} of ${parts.length}.`;
		failed = false;
	}
	function remove(i: number) {
		parts.splice(i, 1);
		list?.querySelector<HTMLElement>(`li:nth-child(${Math.min(i + 1, parts.length)}) input`)?.focus();
	}

	async function pickImage(ev: Event) {
		const input = ev.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || !uploadAction) return;
		uploading = true;
		failed = false;
		status = 'Uploading picture…';
		const r = await uploadImage(file, uploadAction);
		uploading = false;
		if ('error' in r) {
			failed = true;
			status = r.error;
			return;
		}
		status = 'Picture added.';
		add({ type: 'image', src: r.file, alt: title.trim() ? `Picture of ${title.trim()}` : 'Picture', caption: '' }, 0);
	}

	const NAMES: Record<InfoboxItem['type'], string> = { row: 'Row', line: 'Line', section: 'Section', band: 'Shaded line', image: 'Picture', raw: 'Other text' };
	function onkeydown(ev: KeyboardEvent) {
		if (ev.key === 'Enter' && ev.target instanceof HTMLInputElement) ev.preventDefault();
	}
</script>

<Modal open wide title={fresh ? 'Add an infobox' : 'Edit infobox'} {onClose}>
	<!-- svelte-ignore a11y_no_static_element_interactions (only stops Enter from submitting the page's form) -->
	<div class="ib" {onkeydown}>
		<div class="form">
			{#if fresh}
				<div class="style" role="group" aria-label="Start with">
					<button type="button" aria-pressed={style === 'facts'} onclick={() => start('facts')}><strong>Facts</strong><span>A picture and labelled details</span></button>
					<button type="button" aria-pressed={style === 'links'} onclick={() => start('links')}><strong>Links</strong><span>Lists of links under headings</span></button>
				</div>
			{/if}

			<div class="head">
				<label class="grow">Title <input bind:value={title} maxlength="200" autocomplete="off" /></label>
				<label
					>Position
					<select bind:value={side}>
						<option value="right">Right of the text</option>
						<option value="left">Left of the text</option>
						<option value="full">Full width</option>
					</select>
				</label>
				<label
					>Hide button
					<select bind:value={fold}>
						<option value="none">None</option>
						<option value="open">Yes, starts shown</option>
						<option value="closed">Yes, starts hidden</option>
					</select>
				</label>
			</div>

			<ol class="parts" bind:this={list}>
				{#each parts as p, i (p.id)}
					{@const it = p.item}
					<li data-part={p.id} class="part is-{it.type}" aria-label="{NAMES[it.type]} {i + 1}">
						<div class="fields">
							{#if it.type === 'row'}
								<div class="cells" style:--n={it.cells.length - 1}>
									{#each it.cells as _, c}
										<MentionInput id="{uid}-{p.id}-{c}" name="" rows={1} class="ib-field{c ? '' : ' ib-label'}" bind:value={it.cells[c]} {entries} label={c === 0 ? 'Label' : c === 1 ? 'Value' : `Value ${c}`} placeholder={c === 0 ? 'Label' : c === 1 ? 'Value' : 'More'} />
									{/each}
								</div>
							{:else if it.type === 'line'}
								<MentionInput id="{uid}-{p.id}" name="" rows={1} class="ib-field ib-line" bind:value={it.text} {entries} label="Line across the box" placeholder="A line across the box: a note or ((Entry name))" />
							{:else if it.type === 'band'}
								<MentionInput id="{uid}-{p.id}" name="" rows={1} class="ib-field ib-line" bind:value={it.text} {entries} label="Shaded line" placeholder="Shaded line across the box" />
							{:else if it.type === 'section'}
								<div class="section">
									<input bind:value={it.title} maxlength="200" aria-label="Section heading" placeholder={i > 0 ? 'Section heading (empty ends the section above)' : 'Section heading'} autocomplete="off" />
									<select bind:value={it.fold} aria-label="Hide button for this section">
										<option value="none">Always shown</option>
										<option value="open">Can be hidden</option>
										<option value="closed">Starts hidden</option>
									</select>
								</div>
							{:else if it.type === 'image'}
								<div class="pic">
									<img src="{assetBase}/{it.src}?w=160" alt="" />
									<div>
										<input bind:value={it.caption} maxlength="300" aria-label="Caption" placeholder="Caption (optional)" autocomplete="off" />
										<input bind:value={it.alt} maxlength="300" aria-label="Text for screen readers" placeholder="What the picture shows, for screen readers" autocomplete="off" />
									</div>
								</div>
							{:else}
								<pre>{it.text}</pre>
								<p class="hint">This form has no fields for this. It stays as written; change it in the text.</p>
							{/if}
						</div>
						<div class="acts">
							{#if it.type === 'row' && it.cells.length < MAX_CELLS}
								<button type="button" class="act" title="Add a value to this row" aria-label="Add a value to row {i + 1}" onclick={() => it.cells.push('')}><Icon name="panel-right" size="sm" /></button>
							{/if}
							{#if it.type !== 'image' && it.type !== 'raw'}
								<button type="button" class="act" title="Add another below" aria-label="Add another below {i + 1}" onclick={() => add(like(it), i + 1)}><Icon name="plus" size="sm" /></button>
							{/if}
							<button type="button" class="act" title="Move up" aria-label="Move {i + 1} up" disabled={i === 0} onclick={() => move(i, -1)}><Icon name="chevron-up" size="sm" /></button>
							<button type="button" class="act" title="Move down" aria-label="Move {i + 1} down" disabled={i === parts.length - 1} onclick={() => move(i, 1)}><Icon name="chevron-down" size="sm" /></button>
							<button type="button" class="act" title="Remove" aria-label="Remove {i + 1}" onclick={() => remove(i)}><Icon name="x" size="sm" /></button>
						</div>
					</li>
				{/each}
			</ol>

			<div class="adds" role="group" aria-label="Add to the infobox">
				<button type="button" class="btn small" onclick={() => add({ type: 'row', cells: ['', ''] })}><Icon name="plus" size="sm" /> Row</button>
				<button type="button" class="btn small" onclick={() => add({ type: 'section', title: '', fold: 'none' })}><Icon name="plus" size="sm" /> Section</button>
				<button type="button" class="btn small" onclick={() => add({ type: 'line', text: '' })}><Icon name="plus" size="sm" /> Line or link</button>
				<button type="button" class="btn small" onclick={() => add({ type: 'band', text: '' })}><Icon name="plus" size="sm" /> Shaded line</button>
				{#if uploadAction}
					<button type="button" class="btn small" disabled={uploading} onclick={() => fileInput?.click()}><Icon name="image" size="sm" /> Picture</button>
					<input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange={pickImage} aria-label="Picture for the infobox" />
				{/if}
			</div>
			<p class="hint">Type <code>((</code> or @ in a field to link an entry, and press Enter to start a new line. Empty fields are left out.</p>
		</div>

		<div class="preview" role="group" aria-label="Preview">
			<p class="kicker">Preview</p>
			<div class="lore"><RichText body={render(source)} /></div>
		</div>
	</div>

	<div class="foot">
		<button type="button" class="btn primary" disabled={empty || uploading} onclick={() => onSave($state.snapshot(current))}>{fresh ? 'Add to the text' : 'Update the text'}</button>
		<button type="button" class="btn ghost" onclick={onClose}>Cancel</button>
		<span class="status" class:failed role={failed ? 'alert' : 'status'}>{status}</span>
		{#if !fresh}
			<button type="button" class="btn ghost" onclick={onAnother}><Icon name="plus" size="sm" /> Add another</button>
			<button type="button" class="btn ghost" onclick={onRemove}><Icon name="trash-2" size="sm" /> Remove</button>
		{/if}
	</div>
</Modal>

<style>
	.ib {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 19rem; /* the preview is as wide as the box on the page */
		gap: 1.25rem;
		align-items: start;
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		min-width: 0;
	}
	.style {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
	}
	.style button {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		padding: 0.5rem 0.75rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.style span {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.style button[aria-pressed='true'] {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}
	.head label {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.grow {
		flex: 1 1 12rem;
	}
	.form input:not([type='file']),
	select,
	.form :global(.ib-field) {
		width: 100%;
		min-width: 0;
		padding: 0.4rem 0.55rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink);
		font: 400 0.9375rem/1.4 var(--font-ui);
	}
	.form :global(.ib-field) {
		display: block;
		field-sizing: content;
		min-height: 2.2rem;
		resize: none;
	}
	.form :global(.ib-label) {
		font-weight: 700;
	}
	.form :global(.ib-line) {
		text-align: center;
	}
	.parts {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.part {
		display: flex;
		align-items: flex-start;
		gap: 0.4rem;
	}
	.fields {
		flex: 1;
		min-width: 0;
	}
	.cells {
		display: grid;
		grid-template-columns: minmax(0, 0.7fr) repeat(var(--n), minmax(0, 1fr));
		gap: 0.4rem;
	}
	.is-section,
	.is-band {
		padding: 0.3rem 0 0.3rem 0.3rem;
		border-radius: var(--radius-sm);
	}
	.is-section {
		margin-top: 0.35rem;
		background: color-mix(in srgb, var(--accent) 14%, transparent);
	}
	.is-section input {
		font-weight: 700;
	}
	.is-band {
		background: var(--surface-2);
	}
	.section {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 9.5rem;
		gap: 0.4rem;
	}
	.pic {
		display: flex;
		gap: 0.6rem;
	}
	.pic img {
		width: 5rem;
		height: 5rem;
		object-fit: contain;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.pic div {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	pre {
		margin: 0;
		padding: 0.4rem 0.55rem;
		max-height: 8rem;
		overflow: auto;
		white-space: pre-wrap;
		background: var(--surface-2);
		border-radius: var(--radius-sm);
		font-size: 0.8125rem;
	}
	.acts {
		display: flex;
		flex: none;
		justify-content: flex-end;
		width: 9rem;
	}
	.act {
		display: grid;
		place-items: center;
		width: 1.8rem;
		height: 2.2rem;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--ink-2);
		cursor: pointer;
	}
	.act:hover:not(:disabled) {
		background: var(--surface-2);
		color: var(--ink);
	}
	.act:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.act:focus-visible,
	.style button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.adds,
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem;
	}
	.hint {
		margin: 0;
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.preview {
		position: sticky;
		top: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}
	.foot {
		position: sticky;
		bottom: 0;
		z-index: 1;
		margin: 1rem -1.1rem -1.1rem;
		padding: 0.7rem 1.1rem;
		border-top: var(--border-w, 1px) solid var(--rule);
		background: var(--surface);
	}
	.status {
		flex: 1;
		font-size: 0.875rem;
		color: var(--ink-2);
	}
	.failed {
		color: var(--tone-rival);
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.ib {
			grid-template-columns: minmax(0, 1fr);
		}
		.preview {
			position: static;
		}
		.part {
			flex-direction: column;
			gap: 0;
			padding-bottom: 0.3rem;
			border-bottom: var(--border-w, 1px) solid var(--rule);
		}
		.fields,
		.acts {
			width: 100%;
		}
		.act {
			width: 2.75rem;
			height: 2.75rem;
		}
		.section {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
