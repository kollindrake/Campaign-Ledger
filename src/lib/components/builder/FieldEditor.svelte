<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { ALL_KINDS, safeUrl, type FieldDef, type GalleryImage, type LinkItem, type MapMarker, type PrimerItem, newId } from '#lib/home/registry';
	import { KINDS } from '#lib/nav';
	import { doc, toShorthand } from '#lib/richtext';
	import type { DocNode, EntryKind } from '#lib/types';
	import EntrySelect, { type PickEntry } from './EntrySelect.svelte';
	import { uploadImage } from './upload';

	// One configuration field of a homepage block, by kind. Values are written
	// straight into the block's settings; the server validates them again.
	let {
		field,
		settings,
		ctx,
		uid
	}: {
		field: FieldDef;
		settings: Record<string, unknown>;
		ctx: {
			slug: string;
			entries: PickEntry[];
			calendars: { id: string; name: string }[];
			categories: { id: string; name: string; depth: number }[];
			tags: string[];
		};
		uid: string;
	} = $props();

	const key = $derived(field.key);
	const fid = $derived(`${uid}-${field.key}`);
	const asset = (f: string) => `/c/${ctx.slug}/theme-assets/${f}`;
	let busy = $state(false);
	let error = $state('');

	// ---- rich text: edited as shorthand, stored as a document ----
	const initialText = () => {
		if (field.kind !== 'rich') return '';
		const v = settings[field.key] as DocNode | null;
		return v && v.type === 'doc' ? toShorthand(v) : field.default;
	};
	let text = $state(initialText());
	let area = $state<HTMLTextAreaElement>();
	function setText(v: string) {
		text = v;
		settings[key] = doc(v);
	}
	function insert(snippet: string, block = true) {
		const el = area;
		if (!el) return setText(text + snippet);
		const [a, b] = [el.selectionStart, el.selectionEnd];
		const before = text.slice(0, a);
		const pad = block && before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
		const sel = text.slice(a, b);
		const ins = pad + snippet.replace('$SEL', sel || '');
		setText(before + ins + text.slice(b));
		queueMicrotask(() => {
			el.focus();
			el.selectionStart = el.selectionEnd = (before + ins).length;
		});
	}
	let linkPick = $state('');
	async function richImage(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		(e.currentTarget as HTMLInputElement).value = '';
		if (!file) return;
		busy = true;
		const r = await uploadImage(file);
		busy = false;
		if ('error' in r) error = r.error;
		else insert(`![${file.name.replace(/\.\w+$/, '')}](${r.file} "Caption")`);
	}

	// ---- helpers for list values ----
	const list = <T,>() => (Array.isArray(settings[key]) ? (settings[key] as T[]) : []);
	function move<T>(arr: T[], i: number, d: number): T[] {
		const j = i + d;
		if (j < 0 || j >= arr.length) return arr;
		const c = [...arr];
		[c[i], c[j]] = [c[j], c[i]];
		return c;
	}
	async function uploadTo(e: Event, multiple = false) {
		const files = [...((e.currentTarget as HTMLInputElement).files ?? [])];
		(e.currentTarget as HTMLInputElement).value = '';
		if (!files.length) return;
		busy = true;
		error = '';
		for (const f of multiple ? files : files.slice(0, 1)) {
			const r = await uploadImage(f);
			if ('error' in r) {
				error = r.error;
				continue;
			}
			if (multiple) settings[key] = [...list<GalleryImage>(), { file: r.file, alt: '', caption: '' }];
			else settings[key] = r.file;
		}
		busy = false;
	}

	// ---- links ----
	type TargetType = LinkItem['target']['type'];
	function defaultTarget(t: TargetType): LinkItem['target'] {
		if (t === 'entry') return { type: 'entry', id: ctx.entries[0]?.id ?? '' };
		if (t === 'kind') return { type: 'kind', kind: 'character' };
		if (t === 'category') return { type: 'category', id: ctx.categories[0]?.id ?? '' };
		if (t === 'page') return { type: 'page', page: 'directory' };
		return { type: 'url', url: 'https://' };
	}
	const setLink = (i: number, patch: Partial<LinkItem>) => (settings[key] = list<LinkItem>().map((l, j) => (j === i ? { ...l, ...patch } : l)));

	// ---- markers ----
	let placing = $state(false);
	function placeMarker(e: MouseEvent) {
		if (!placing) return;
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const x = Math.round(((e.clientX - r.left) / r.width) * 1000) / 10;
		const y = Math.round(((e.clientY - r.top) / r.height) * 1000) / 10;
		settings[key] = [...list<MapMarker>(), { id: newId('m'), x, y, label: `Marker ${list().length + 1}`, entryId: null, visibility: 'members' }];
		placing = false;
	}
	const setMarker = (i: number, patch: Partial<MapMarker>) => (settings[key] = list<MapMarker>().map((m, j) => (j === i ? { ...m, ...patch } : m)));
	let newTag = $state('');
</script>

<div class="field kind-{field.kind}">
	{#if field.kind === 'toggle'}
		<label class="check"><input type="checkbox" checked={settings[key] === true} onchange={(e) => (settings[key] = e.currentTarget.checked)} /> {field.label}</label>
	{:else}
		<label for={fid} class="label">{field.label}</label>
	{/if}

	{#if field.kind === 'text'}
		<input id={fid} type="text" value={String(settings[key] ?? '')} maxlength={field.max} placeholder={field.placeholder} oninput={(e) => (settings[key] = e.currentTarget.value)} />
	{:else if field.kind === 'textarea'}
		<textarea id={fid} rows="3" maxlength={field.max} placeholder={field.placeholder} value={String(settings[key] ?? '')} oninput={(e) => (settings[key] = e.currentTarget.value)}></textarea>
	{:else if field.kind === 'number'}
		<input id={fid} type="number" min={field.min} max={field.max} step={field.step ?? 1} value={Number(settings[key] ?? field.default)} oninput={(e) => (settings[key] = Number(e.currentTarget.value))} />
	{:else if field.kind === 'select'}
		<select id={fid} value={String(settings[key] ?? field.default)} onchange={(e) => (settings[key] = e.currentTarget.value)}>
			{#each field.options as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
		</select>
	{:else if field.kind === 'rich'}
		<div class="toolbar" role="toolbar" aria-label="Insert">
			<button type="button" onclick={() => insert('## Heading')} title="Heading">H</button>
			<button type="button" onclick={() => insert('**$SEL**', false)} title="Bold"><strong>B</strong></button>
			<button type="button" onclick={() => insert('_$SEL_', false)} title="Italic"><em>I</em></button>
			<button type="button" onclick={() => insert('- First\n- Second')} title="Bulleted list">• List</button>
			<button type="button" onclick={() => insert('1. First\n2. Second')} title="Numbered list">1. List</button>
			<button type="button" onclick={() => insert('> Quotation\n> — Who said it')} title="Quote">“ ”</button>
			<button type="button" onclick={() => insert(':::callout lore Title\nText\n:::')} title="Callout box">Callout</button>
			<button type="button" onclick={() => insert(':::spoiler Reveal\nHidden text\n:::')} title="Spoiler">Spoiler</button>
			<button type="button" onclick={() => insert(':::details Summary\nMore detail\n:::')} title="Collapsible section">Collapsible</button>
			<button type="button" onclick={() => insert('| Name | Notes |\n| --- | --- |\n| One | Two |')} title="Table">Table</button>
			<button type="button" onclick={() => insert(':::columns\nLeft column\n+++\nRight column\n:::')} title="Two columns">Columns</button>
			<button type="button" onclick={() => insert('---')} title="Divider">―</button>
			<label class="tb-upload" title="Insert an image">Image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange={richImage} /></label>
		</div>
		<textarea id={fid} bind:this={area} rows="8" class="mono" value={text} oninput={(e) => setText(e.currentTarget.value)} spellcheck="true"></textarea>
		<div class="mention">
			<EntrySelect id="{fid}-link" entries={ctx.entries} value={linkPick} emptyLabel="Link an entry…" onchange={(v) => (linkPick = v)} />
			<button
				type="button"
				class="btn small"
				disabled={!linkPick}
				onclick={() => {
					insert(`[[${linkPick}]]`, false);
					linkPick = '';
				}}>Insert link</button
			>
		</div>
	{:else if field.kind === 'entry'}
		<EntrySelect id={fid} entries={ctx.entries} kinds={field.kinds} value={String(settings[key] ?? '')} emptyLabel={key === 'leadId' || key === 'entryId' ? '— Campaign featured entry —' : '— None —'} onchange={(v) => (settings[key] = v)} />
	{:else if field.kind === 'entries'}
		{@const ids = list<string>()}
		<ol class="items">
			{#each ids as eid, i (eid)}
				{@const e = ctx.entries.find((x) => x.id === eid)}
				<li>
					<span class="grow">{e?.name ?? 'Missing entry'}{e?.gmOnly ? ' (GM only)' : ''}</span>
					<button type="button" class="icon" onclick={() => (settings[key] = move(ids, i, -1))} disabled={i === 0} aria-label="Move up">↑</button>
					<button type="button" class="icon" onclick={() => (settings[key] = move(ids, i, 1))} disabled={i === ids.length - 1} aria-label="Move down">↓</button>
					<button type="button" class="icon" onclick={() => (settings[key] = ids.filter((x) => x !== eid))} aria-label="Remove {e?.name}"><Icon name="close" size={14} /></button>
				</li>
			{/each}
		</ol>
		<EntrySelect id={fid} entries={ctx.entries} kinds={field.kinds} exclude={ids} emptyLabel="Add an entry…" onchange={(v) => v && (settings[key] = [...ids, v])} />
	{:else if field.kind === 'kinds'}
		{@const ks = list<EntryKind>()}
		<div class="checks" id={fid}>
			{#each ALL_KINDS as k (k)}
				<label class="check"><input type="checkbox" checked={ks.includes(k)} onchange={(e) => (settings[key] = e.currentTarget.checked ? [...ks, k] : ks.filter((x) => x !== k))} /> {KINDS[k].label}</label>
			{/each}
		</div>
	{:else if field.kind === 'tags'}
		{@const ts = list<string>()}
		<div class="checks" id={fid}>
			{#each [...new Set([...ctx.tags, ...ts])] as t (t)}
				<label class="check"><input type="checkbox" checked={ts.includes(t)} onchange={(e) => (settings[key] = e.currentTarget.checked ? [...ts, t] : ts.filter((x) => x !== t))} /> #{t}</label>
			{:else}
				<span class="hint">No tags in this campaign yet.</span>
			{/each}
		</div>
		<div class="row">
			<input type="text" placeholder="Another tag" bind:value={newTag} aria-label="Add a tag" />
			<button
				type="button"
				class="btn small"
				onclick={() => {
					const t = newTag.trim().toLocaleLowerCase();
					if (t && !ts.includes(t)) settings[key] = [...ts, t];
					newTag = '';
				}}>Add</button
			>
		</div>
	{:else if field.kind === 'image'}
		{#if settings[key]}
			<img class="thumb" src={asset(String(settings[key]))} alt="" />
			<div class="row">
				<label class="btn small upload">Replace<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange={(e) => uploadTo(e)} /></label>
				<button type="button" class="btn small ghost" onclick={() => (settings[key] = '')}>Remove</button>
			</div>
		{:else}
			<label class="btn small upload" id={fid}><Icon name="image" size={16} /> Upload image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange={(e) => uploadTo(e)} /></label>
		{/if}
		<p class="hint">PNG, JPEG, WebP or GIF up to 8 MB. Large photos are resized in your browser before upload.</p>
	{:else if field.kind === 'images'}
		{@const imgs = list<GalleryImage>()}
		<ol class="items imgs">
			{#each imgs as img, i (img.file + i)}
				<li>
					<img class="mini" src={asset(img.file)} alt="" />
					<div class="grow col">
						<input type="text" placeholder="Description (alt text)" value={img.alt} oninput={(e) => (settings[key] = imgs.map((x, j) => (j === i ? { ...x, alt: e.currentTarget.value } : x)))} aria-label="Image {i + 1} description" />
						<input type="text" placeholder="Caption" value={img.caption} oninput={(e) => (settings[key] = imgs.map((x, j) => (j === i ? { ...x, caption: e.currentTarget.value } : x)))} aria-label="Image {i + 1} caption" />
					</div>
					<div class="col">
						<button type="button" class="icon" onclick={() => (settings[key] = move(imgs, i, -1))} disabled={i === 0} aria-label="Move up">↑</button>
						<button type="button" class="icon" onclick={() => (settings[key] = imgs.filter((_, j) => j !== i))} aria-label="Remove image {i + 1}"><Icon name="close" size={14} /></button>
					</div>
				</li>
			{/each}
		</ol>
		<label class="btn small upload" id={fid}><Icon name="plus" size={16} /> Add images<input type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" onchange={(e) => uploadTo(e, true)} /></label>
	{:else if field.kind === 'links'}
		{@const links = list<LinkItem>()}
		<ol class="items links">
			{#each links as l, i (i)}
				<li class="link-item">
					<input type="text" placeholder="Label (optional)" value={l.label} oninput={(e) => setLink(i, { label: e.currentTarget.value })} aria-label="Link {i + 1} label" />
					<select value={l.target.type} onchange={(e) => setLink(i, { target: defaultTarget(e.currentTarget.value as TargetType) })} aria-label="Link {i + 1} goes to">
						<option value="entry">An entry</option>
						<option value="kind">A list of entries</option>
						<option value="category">A directory</option>
						<option value="page">A campaign page</option>
						<option value="url">A web address (https)</option>
					</select>
					{#if l.target.type === 'entry'}
						<EntrySelect id="{fid}-{i}" entries={ctx.entries} value={l.target.id} onchange={(v) => setLink(i, { target: { type: 'entry', id: v } })} />
					{:else if l.target.type === 'kind'}
						<select value={l.target.kind} onchange={(e) => setLink(i, { target: { type: 'kind', kind: e.currentTarget.value as EntryKind } })} aria-label="Kind">
							{#each ALL_KINDS as k (k)}<option value={k}>{KINDS[k].label}</option>{/each}
						</select>
					{:else if l.target.type === 'category'}
						<select value={l.target.id} onchange={(e) => setLink(i, { target: { type: 'category', id: e.currentTarget.value } })} aria-label="Directory">
							{#each ctx.categories as c (c.id)}<option value={c.id}>{'— '.repeat(c.depth)}{c.name}</option>{/each}
						</select>
					{:else if l.target.type === 'page'}
						<select value={l.target.page} onchange={(e) => setLink(i, { target: { type: 'page', page: e.currentTarget.value as 'directory' } })} aria-label="Page">
							<option value="directory">World encyclopedia</option>
							<option value="relations">Relations</option>
							<option value="bookmarks">Bookmarks</option>
							<option value="search">Search</option>
							<option value="random">Random entry</option>
						</select>
					{:else}
						<input type="url" value={l.target.url} oninput={(e) => setLink(i, { target: { type: 'url', url: e.currentTarget.value } })} aria-label="Web address" />
					{/if}
					<div class="row">
						<select value={l.style} onchange={(e) => setLink(i, { style: e.currentTarget.value as 'primary' })} aria-label="Link {i + 1} style">
							<option value="primary">Primary</option>
							<option value="secondary">Secondary</option>
						</select>
						<button type="button" class="icon" onclick={() => (settings[key] = move(links, i, -1))} disabled={i === 0} aria-label="Move up">↑</button>
						<button type="button" class="icon" onclick={() => (settings[key] = links.filter((_, j) => j !== i))} aria-label="Remove link {i + 1}"><Icon name="close" size={14} /></button>
					</div>
				</li>
			{/each}
		</ol>
		<button type="button" class="btn small" id={fid} onclick={() => (settings[key] = [...links, { label: '', target: defaultTarget('entry'), style: links.length ? 'secondary' : 'primary' }])}>
			<Icon name="plus" size={16} /> Add link
		</button>
	{:else if field.kind === 'primer'}
		{@const items = list<PrimerItem>()}
		<ol class="items">
			{#each items as it, i (it.entryId)}
				{@const e = ctx.entries.find((x) => x.id === it.entryId)}
				<li>
					<div class="grow col">
						<span class="ename">{e?.name ?? 'Missing entry'}</span>
						<input type="text" placeholder="Label, e.g. Major factions" value={it.label} oninput={(ev) => (settings[key] = items.map((x, j) => (j === i ? { ...x, label: ev.currentTarget.value } : x)))} aria-label="Label for {e?.name}" />
					</div>
					<button type="button" class="icon" onclick={() => (settings[key] = move(items, i, -1))} disabled={i === 0} aria-label="Move up">↑</button>
					<button type="button" class="icon" onclick={() => (settings[key] = move(items, i, 1))} disabled={i === items.length - 1} aria-label="Move down">↓</button>
					<button type="button" class="icon" onclick={() => (settings[key] = items.filter((_, j) => j !== i))} aria-label="Remove {e?.name}"><Icon name="close" size={14} /></button>
				</li>
			{/each}
		</ol>
		<EntrySelect id={fid} entries={ctx.entries} exclude={items.map((x) => x.entryId)} emptyLabel="Add recommended reading…" onchange={(v) => v && (settings[key] = [...items, { entryId: v, label: '' }])} />
		{#if !items.length}<p class="hint">Empty: the primer suggests one entry of each important kind.</p>{/if}
	{:else if field.kind === 'markers'}
		{@const markers = list<MapMarker>()}
		{#if settings.file}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (markers can also be added with the button and edited by number) -->
			<div class="mapedit" class:placing onclick={placeMarker}>
				<img src={asset(String(settings.file))} alt="" draggable="false" />
				{#each markers as m, i (m.id)}<span class="mk" style="left:{m.x}%;top:{m.y}%">{i + 1}</span>{/each}
			</div>
			<button type="button" class="btn small" class:primary={placing} onclick={() => (placing = !placing)}>{placing ? 'Click the map to place it…' : 'Place a marker'}</button>
		{:else}
			<p class="hint">Upload the map image first, then place markers on it.</p>
		{/if}
		<ol class="items">
			{#each markers as m, i (m.id)}
				<li class="marker">
					<span class="num">{i + 1}</span>
					<div class="grow col">
						<input type="text" value={m.label} oninput={(e) => setMarker(i, { label: e.currentTarget.value })} aria-label="Marker {i + 1} label" />
						<EntrySelect id="{fid}-m{i}" entries={ctx.entries} value={m.entryId ?? ''} emptyLabel="No linked entry" onchange={(v) => setMarker(i, { entryId: v || null })} />
						<div class="row">
							<label class="tiny">Across % <input type="number" min="0" max="100" step="0.5" value={m.x} oninput={(e) => setMarker(i, { x: Number(e.currentTarget.value) })} /></label>
							<label class="tiny">Down % <input type="number" min="0" max="100" step="0.5" value={m.y} oninput={(e) => setMarker(i, { y: Number(e.currentTarget.value) })} /></label>
							<label class="check tiny"><input type="checkbox" checked={m.visibility === 'gm'} onchange={(e) => setMarker(i, { visibility: e.currentTarget.checked ? 'gm' : 'members' })} /> GM only</label>
						</div>
					</div>
					<button type="button" class="icon" onclick={() => (settings[key] = markers.filter((_, j) => j !== i))} aria-label="Remove marker {i + 1}"><Icon name="close" size={14} /></button>
				</li>
			{/each}
		</ol>
	{:else if field.kind === 'calendar'}
		<select id={fid} value={String(settings[key] ?? '')} onchange={(e) => (settings[key] = e.currentTarget.value)}>
			<option value="">— Campaign's main calendar —</option>
			{#each ctx.calendars as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
		</select>
	{:else if field.kind === 'category'}
		<select id={fid} value={String(settings[key] ?? '')} onchange={(e) => (settings[key] = e.currentTarget.value)}>
			<option value="">— Top level —</option>
			{#each ctx.categories as c (c.id)}<option value={c.id}>{'— '.repeat(c.depth)}{c.name}</option>{/each}
		</select>
		{#if !ctx.categories.length}<p class="hint">Make directories in <a href="/c/{ctx.slug}/configuration/structure/directories">Directory Manager</a>.</p>{/if}
	{:else if field.kind === 'url'}
		{@const raw = String(settings[key] ?? '')}
		<input id={fid} type="url" value={raw} placeholder="https://" oninput={(e) => (settings[key] = e.currentTarget.value)} />
		{#if raw && !safeUrl(raw, field.accept)}
			<p class="warn" role="alert">{field.accept === 'video' ? 'Use a YouTube or Vimeo link starting with https://' : 'Use an https link ending in .mp3, .ogg, .wav or .m4a'}. It won't be saved otherwise.</p>
		{/if}
	{/if}
	{#if field.hint && field.kind !== 'rich'}<p class="hint">{field.hint}</p>{/if}
	{#if field.kind === 'rich'}<p class="hint">{field.hint}</p>{/if}
	{#if busy}<p class="hint" aria-live="polite">Uploading…</p>{/if}
	{#if error}<p class="warn" role="alert">{error}</p>{/if}
</div>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.label {
		font-weight: 700;
		font-size: 0.875rem;
	}
	input[type='text'],
	input[type='url'],
	input[type='number'],
	select,
	textarea {
		width: 100%;
		padding: 0.4rem 0.55rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: 0.9rem;
	}
	textarea {
		resize: vertical;
	}
	.mono {
		font-family: ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace;
		font-size: 0.8125rem;
		line-height: 1.5;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.9rem;
	}
	.checks {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.2rem 0.75rem;
	}
	.hint {
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	.warn {
		font-size: 0.8125rem;
		color: var(--hidden);
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem;
	}
	.toolbar button,
	.tb-upload {
		padding: 0.15rem 0.45rem;
		border-radius: 4px;
		border: 1px solid var(--rule);
		background: var(--surface-2);
		font-size: 0.75rem;
		cursor: pointer;
		position: relative;
	}
	.tb-upload input,
	.upload input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
		width: 100%;
	}
	.upload {
		position: relative;
		overflow: hidden;
		width: fit-content;
	}
	.mention,
	.row {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.mention > :global(:first-child) {
		flex: 1;
	}
	.small {
		min-height: 2rem;
		font-size: 0.8125rem;
		padding: 0.25rem 0.6rem;
	}
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.items > li {
		display: flex;
		gap: 0.35rem;
		align-items: center;
		padding: 0.35rem 0.45rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-size: 0.875rem;
	}
	.link-item {
		flex-direction: column;
		align-items: stretch !important;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.ename {
		font-weight: 700;
	}
	.icon {
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 1.75rem;
		flex: none;
		border: 1px solid var(--rule);
		border-radius: 4px;
		background: var(--surface);
		cursor: pointer;
	}
	.icon:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.thumb {
		max-width: 100%;
		max-height: 9rem;
		object-fit: contain;
		border-radius: var(--radius-sm);
		align-self: flex-start;
	}
	.mini {
		width: 3.5rem;
		height: 3.5rem;
		object-fit: cover;
		border-radius: 4px;
	}
	.mapedit {
		position: relative;
		border-radius: var(--radius-sm);
		overflow: hidden;
		border: 1px solid var(--rule);
	}
	.mapedit.placing {
		cursor: crosshair;
		outline: 3px solid var(--focus);
	}
	.mapedit img {
		display: block;
		width: 100%;
		user-select: none;
	}
	.mk,
	.num {
		display: grid;
		place-items: center;
		width: 1.4rem;
		height: 1.4rem;
		border-radius: 50%;
		background: #b0382a;
		color: #fff;
		font-size: 0.7rem;
		font-weight: 700;
		flex: none;
	}
	.mk {
		position: absolute;
		transform: translate(-50%, -50%);
		box-shadow: 0 0 0 2px #fff;
	}
	.marker {
		align-items: flex-start !important;
	}
	.tiny {
		font-size: 0.75rem;
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}
	.tiny input[type='number'] {
		width: 4.5rem;
		padding: 0.2rem 0.3rem;
	}
</style>
