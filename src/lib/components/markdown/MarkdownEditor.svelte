<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { doc } from '#lib/richtext';
	import { renderRich } from '#lib/render-doc';
	import { nameLink, resolveTitleLinks, titleIndex, type Ambiguous } from '#lib/wikilinks';
	import { imageToMarkdown } from '#lib/richtext';
	import { findPicture, pictureSpot } from '#lib/text-picture';
	import type { EntryRef, ImageAttrs, MediaKind } from '#lib/types';
	import { pickedKind } from '#lib/media';
	import { uploadImage } from '../builder/upload';
	import { uploadMedia } from './media-upload';
	import MentionInput, { type Mentionable } from '../MentionInput.svelte';
	import RichText from '../RichText.svelte';
	import MarkdownGuide from './MarkdownGuide.svelte';
	import InfoboxEditor from './InfoboxEditor.svelte';
	import PictureEditor from './PictureEditor.svelte';
	import MediaEditor from './MediaEditor.svelte';
	import * as md from './commands';
	import { findInfoboxes, infoboxToMarkdown, parseInfobox, type Infobox } from '#lib/infobox';

	// The Markdown editor used for entry text: a toolbar, the source, and a live
	// preview rendered exactly as readers will see it. Every toolbar action is a
	// plain text edit made through the browser, so Ctrl+Z undoes it.
	let {
		id,
		name,
		value = $bindable(''),
		entries,
		slug,
		uploadAction = null,
		label = 'Text',
		describedby,
		subject = '',
		onsave
	}: {
		id: string;
		name: string;
		value?: string;
		entries: Mentionable[];
		/** the campaign, for image and link addresses in the preview */
		slug: string;
		/** a form action that stores an image upload (returns { file }), or null for no uploads */
		uploadAction?: string | null;
		label?: string;
		describedby?: string;
		/** what the text is about: a new infobox's title */
		subject?: string;
		/** Ctrl+S */
		onsave?: () => void;
	} = $props();

	type View = 'write' | 'split' | 'preview';
	let view = $state<View>('write');
	let ta = $state<HTMLTextAreaElement>();
	let guide = $state(false);
	let toneMenu = $state(false);
	let uploadStatus = $state('');

	const VIEW_KEY = 'ledger.md-view';
	onMount(() => {
		let saved: string | null = null;
		try {
			saved = localStorage.getItem(VIEW_KEY);
		} catch {
			/* storage unavailable */
		}
		view = saved === 'write' || saved === 'split' || saved === 'preview' ? saved : window.innerWidth >= 1100 ? 'split' : 'write';
	});
	function setView(v: View) {
		view = v;
		try {
			localStorage.setItem(VIEW_KEY, v);
		} catch {
			/* storage unavailable */
		}
		if (v !== 'preview') requestAnimationFrame(() => ta?.focus());
	}

	// ----- live preview, a moment after typing stops -----
	let previewSrc = $state('');
	$effect(() => {
		const v = value;
		if (view === 'write') return;
		const t = setTimeout(() => (previewSrc = v), previewSrc ? 150 : 0);
		return () => clearTimeout(t);
	});
	const byId = $derived(new Map(entries.map((e) => [e.id, e])));
	const linkIndex = $derived(titleIndex(entries));
	const render = (source: string) =>
		renderRich(doc(resolveTitleLinks(source, linkIndex).text), {
			resolve: (eid): EntryRef | null => {
				const e = byId.get(eid);
				return e ? { id: e.id, slug: e.slug, name: e.name, kind: e.kind, visibility: e.gmOnly ? 'gm' : 'members' } : null;
			},
			asset: (f) => `/c/${slug}/theme-assets/${f}`,
			gm: true,
			summary: (eid) => byId.get(eid)?.summary ?? ''
		});
	const preview = $derived(render(previewSrc));
	// ----- links that need a choice: a name several entries share, or one that matches nothing -----
	let checkSrc = $state('');
	$effect(() => {
		const v = value;
		const t = setTimeout(() => (checkSrc = v), 300);
		return () => clearTimeout(t);
	});
	const linkCheck = $derived.by(() => {
		if (!entries.length || (!checkSrc.includes('((') && !checkSrc.includes('[['))) return { ambiguous: [] as Ambiguous[], unresolved: [] as string[] };
		const r = resolveTitleLinks(checkSrc, linkIndex);
		const seen = new Set<string>();
		return {
			ambiguous: r.ambiguous.filter((a) => !seen.has(a.name.toLocaleLowerCase()) && seen.add(a.name.toLocaleLowerCase())),
			unresolved: [...new Set(r.unresolved)].slice(0, 6)
		};
	});

	/** Point the first link that names `name` at one entry, by its unique identifier. */
	function choose(a: Ambiguous, slug: string) {
		const target = a.candidates.find((c) => c.slug === slug);
		if (!ta || !target) return;
		const esc = a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const re = new RegExp(`(!?)\\(\\(\\s*${esc}\\s*(?:\\|([^\\n]*?))?\\)\\)(?!\\))|(!?)\\[\\[\\s*${esc}\\s*(?:\\|([^\\]\\n]*))?\\]\\]`, 'i');
		const m = re.exec(ta.value);
		if (!m) return;
		const embed = !!(m[1] || m[3]);
		const label = m[2] ?? m[4] ?? null;
		const token = nameLink(target, true, label?.trim() || null, embed);
		run(() => ({ from: m.index, to: m.index + m[0].length, insert: token, selStart: m.index + token.length, selEnd: m.index + token.length }));
	}

	const words = $derived((value.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length);

	// ----- editing -----
	function run(cmd: (s: md.Sel) => md.Edit | null) {
		if (!ta) return;
		const e = cmd({ text: ta.value, start: ta.selectionStart, end: ta.selectionEnd });
		if (!e) return;
		ta.focus();
		ta.setSelectionRange(e.from, e.to);
		const ok = e.insert !== '' && document.execCommand?.('insertText', false, e.insert);
		if (!ok) {
			ta.setRangeText(e.insert, e.from, e.to, 'end');
			ta.dispatchEvent(new Event('input', { bubbles: true }));
		}
		value = ta.value;
		ta.setSelectionRange(e.selStart, e.selEnd);
	}

	// ----- infobox: a form over the text's :::infobox block -----
	let infobox = $state<{ box: Infobox | null; at: { from: number; to: number } | null } | null>(null);
	/** Open the infobox the cursor is in, or the text's first one; without any, start a new one. */
	function openInfobox() {
		if (!ta) return;
		const all = findInfoboxes(ta.value);
		const caret = ta.selectionStart;
		const at = all.find((b) => caret >= b.from && caret <= b.to) ?? all[0] ?? null;
		infobox = { box: at && parseInfobox(ta.value.slice(at.from, at.to)), at };
	}
	async function closeInfobox(edit?: (s: md.Sel) => md.Edit) {
		infobox = null;
		// the text can't take focus until the dialog has closed
		await tick();
		if (edit) run(edit);
	}
	function saveInfobox(box: Infobox) {
		const at = infobox?.at;
		const block = infoboxToMarkdown(box);
		closeInfobox((s) => {
			if (at) return { ...at, insert: block, selStart: at.from + block.length, selEnd: at.from + block.length };
			// the first one goes above the text, which then runs beside it; another goes after the current paragraph
			if (!findInfoboxes(s.text).length) return md.insertBlock({ text: s.text, start: 0, end: 0 }, block);
			const last = findInfoboxes(s.text).find((b) => s.start >= b.from && s.start <= b.to);
			const gap = s.text.indexOf('\n\n', last?.to ?? s.start);
			const end = last?.to ?? (gap < 0 ? s.text.length : gap);
			return md.insertBlock({ text: s.text, start: end, end }, block);
		});
	}
	function removeInfobox() {
		const at = infobox?.at;
		if (!at) return;
		closeInfobox((s) => {
			const to = at.to + /^\n{0,2}/.exec(s.text.slice(at.to))![0].length;
			return { from: at.from, to, insert: '', selStart: at.from, selEnd: at.from };
		});
	}

	// ----- a picture, video or audio in the text: a form over one line -----
	let picture = $state<{ kind: 'image' | MediaKind; image: ImageAttrs | null; at: { from: number; to: number } | null; caret: number } | null>(null);
	/** Open the picture (or video, or audio) the cursor is on; anywhere else, start a new one. */
	function openPicture(kind: 'image' | MediaKind) {
		if (!ta) return;
		const caret = ta.selectionStart;
		const on = findPicture(ta.value, caret, kind);
		picture = { kind, image: on?.image ?? null, at: on && { from: on.from, to: on.to }, caret };
	}
	async function closePicture(edit?: (s: md.Sel) => md.Edit) {
		picture = null;
		await tick();
		if (edit) run(edit);
	}
	function savePicture(image: ImageAttrs) {
		if (!picture) return;
		const { at, caret } = picture;
		const line = imageToMarkdown(image);
		closePicture((s) => {
			if (at) return { ...at, insert: line, selStart: at.from + line.length, selEnd: at.from + line.length };
			const spot = pictureSpot(s.text, caret, image.align === 'left' || image.align === 'right');
			return md.insertBlock({ text: s.text, start: spot, end: spot }, line);
		});
	}
	function removePicture() {
		const at = picture?.at;
		if (!at) return;
		closePicture((s) => {
			const to = at.to + /^\n{0,2}/.exec(s.text.slice(at.to))![0].length;
			return { from: at.from, to, insert: '', selStart: at.from, selEnd: at.from };
		});
	}

	const TONES = [
		{ id: 'note', label: 'Note' },
		{ id: 'lore', label: 'Lore' },
		{ id: 'warning', label: 'Warning' },
		{ id: 'danger', label: 'Danger' },
		{ id: 'success', label: 'Success' }
	];

	const ALIGN_BTNS: { label: string; value: 'center' | 'right' | 'justify' | null; d: string }[] = [
		{ label: 'Align left', value: null, d: 'M2 3.5h12M2 6.5h8M2 9.5h12M2 12.5h8' },
		{ label: 'Centre', value: 'center', d: 'M2 3.5h12M4 6.5h8M2 9.5h12M4 12.5h8' },
		{ label: 'Align right', value: 'right', d: 'M2 3.5h12M6 6.5h8M2 9.5h12M6 12.5h8' },
		{ label: 'Justify', value: 'justify', d: 'M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h12' }
	];

	function mention() {
		run((s) => md.insertInline(s, s.start > 0 && !/[\s(]/.test(s.text[s.start - 1]) ? ' ((' : '(('));
		// opening the list is MentionInput's job: it listens for input
	}

	const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
	const isMedia = (f: File) => !IMAGE_TYPES.includes(f.type) && pickedKind(f) !== null;
	const filesIn = (list: FileList | null | undefined) => [...(list ?? [])].filter((f) => IMAGE_TYPES.includes(f.type) || isMedia(f));

	let adding = false;
	let gone = false;
	onDestroy(() => (gone = true));
	/** Upload images, video and audio one by one and put each in the text as its own block, where the cursor is. */
	async function addFiles(files: File[]) {
		if (!files.length || !uploadAction || adding) return;
		adding = true;
		try {
			await uploadEach(files, uploadAction);
		} finally {
			adding = false;
		}
	}
	async function uploadEach(files: File[], action: string) {
		let added = 0;
		for (const [i, file] of files.entries()) {
			const what = isMedia(file) ? pickedKind(file)! : 'image';
			const working = files.length > 1 ? `Uploading file ${i + 1} of ${files.length}…` : `Uploading ${what}…`;
			uploadStatus = working;
			const r = what === 'image' ? await uploadImage(file, action) : await uploadMedia(file, slug, { onprogress: (p) => (uploadStatus = `${working} ${p}%`), cancelled: () => gone });
			if (!r) return;
			if ('error' in r) {
				uploadStatus = files.length > 1 ? `${file.name}: ${r.error}` : r.error;
				return;
			}
			const named = file.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').replace(/[\]\n"]/g, '').trim();
			const alt = !named || /^image$/i.test(named) ? what[0].toUpperCase() + what.slice(1) : named;
			run((s) => md.insertBlock(s, `![${alt}](${r.file} "")`, 0));
			added++;
		}
		uploadStatus = added > 1 ? `${added} files added.` : `${isMedia(files[0]) ? 'Player' : 'Image'} added.`;
	}

	// Pasting or dropping an image, video or audio file into the text uploads it.
	function onpaste(ev: ClipboardEvent) {
		const files = filesIn(ev.clipboardData?.files);
		if (!files.length || !uploadAction) return;
		ev.preventDefault();
		addFiles(files);
	}
	let dropping = $state(false);
	function ondragover(ev: DragEvent) {
		if (!uploadAction || !ev.dataTransfer?.types.includes('Files')) return;
		ev.preventDefault();
		ev.dataTransfer.dropEffect = 'copy';
		dropping = true;
	}
	function ondrop(ev: DragEvent) {
		dropping = false;
		const files = filesIn(ev.dataTransfer?.files);
		if (!uploadAction || !ev.dataTransfer?.types.includes('Files')) return;
		ev.preventDefault();
		if (!files.length) {
			uploadStatus = 'Use a PNG, JPEG, WebP or GIF image, a video or an audio file.';
			return;
		}
		ta?.focus();
		addFiles(files);
	}

	function onkeys(ev: KeyboardEvent) {
		const mod = ev.ctrlKey || ev.metaKey;
		const k = ev.key.toLowerCase();
		if (mod && !ev.altKey) {
			const map: Record<string, () => void> = {
				b: () => run((s) => md.wrap(s, '**', '**', 'bold text')),
				i: () => run((s) => md.wrap(s, '*', '*', 'italic text')),
				u: () => run((s) => md.wrap(s, '++', '++', 'underlined text')),
				k: () => run(md.link),
				s: () => onsave?.()
			};
			if (ev.shiftKey && k === 'x') {
				ev.preventDefault();
				return run((s) => md.wrap(s, '~~', '~~', 'struck text'));
			}
			if (!ev.shiftKey && map[k]) {
				ev.preventDefault();
				map[k]();
			}
			return;
		}
		if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
			if (!ta) return;
			const e = md.continueList({ text: ta.value, start: ta.selectionStart, end: ta.selectionEnd });
			if (e) {
				ev.preventDefault();
				run(() => e);
			}
			return;
		}
		if (ev.key === 'Tab' && !mod && !ev.altKey && ta) {
			// Tab indents list items only; elsewhere it moves focus as usual.
			const s = { text: ta.value, start: ta.selectionStart, end: ta.selectionEnd };
			if (md.onListLine(s)) {
				ev.preventDefault();
				run((x) => md.indentLines(x, ev.shiftKey ? -1 : 1));
			}
		}
	}
</script>

<div class="md-editor view-{view}">
	<div class="md-bar">
		<div class="md-tools" role="toolbar" aria-label="Formatting" aria-controls={id}>
			<div class="grp" role="group" aria-label="Headings">
				<button type="button" title="Large heading" onclick={() => run((s) => md.heading(s, 2))}>H2</button>
				<button type="button" title="Heading" onclick={() => run((s) => md.heading(s, 3))}>H3</button>
				<button type="button" title="Small heading" onclick={() => run((s) => md.heading(s, 4))}>H4</button>
			</div>
			<div class="grp" role="group" aria-label="Text style">
				<button type="button" title="Bold (Ctrl+B)" onclick={() => run((s) => md.wrap(s, '**', '**', 'bold text'))}><strong>B</strong></button>
				<button type="button" title="Italic (Ctrl+I)" onclick={() => run((s) => md.wrap(s, '*', '*', 'italic text'))}><em class="serif">I</em></button>
				<button type="button" title="Underline (Ctrl+U)" onclick={() => run((s) => md.wrap(s, '++', '++', 'underlined text'))}><u>U</u></button>
				<button type="button" title="Strikethrough (Ctrl+Shift+X)" onclick={() => run((s) => md.wrap(s, '~~', '~~', 'struck text'))}><s>S</s></button>
				<button type="button" title="Highlight" onclick={() => run((s) => md.wrap(s, '==', '==', 'highlighted'))}><span class="hl">H</span></button>
				<button type="button" title="Superscript" onclick={() => run((s) => md.wrap(s, '^', '^', 'sup'))}>x<sup>2</sup></button>
				<button type="button" title="Subscript" onclick={() => run((s) => md.wrap(s, '~', '~', 'sub'))}>x<sub>2</sub></button>
				<button type="button" title="Inline code" onclick={() => run((s) => md.wrap(s, '`', '`', 'code'))}><code>&lt;/&gt;</code></button>
			</div>
			<div class="grp" role="group" aria-label="Links">
				<button type="button" title="Link to a web page (Ctrl+K)" onclick={() => run(md.link)}>Link</button>
				<button type="button" title="Link to an entry (or type (( )" onclick={mention}>(( Entry</button>
				<button type="button" title="Footnote" onclick={() => run(md.footnote)}>Note¹</button>
			</div>
			<div class="grp" role="group" aria-label="Lists">
				<button type="button" title="Bulleted list" onclick={() => run((s) => md.prefixLines(s, '- '))}>• List</button>
				<button type="button" title="Numbered list" onclick={() => run((s) => md.prefixLines(s, '1. '))}>1. List</button>
				<button type="button" title="Checklist" onclick={() => run((s) => md.prefixLines(s, '- [ ] '))}>☐ Tasks</button>
			</div>
			<div class="grp" role="group" aria-label="Blocks">
				<button type="button" title="Quotation" onclick={() => run((s) => md.prefixLines(s, '> '))}>“ Quote</button>
				<span class="menu-wrap">
					<button type="button" title="Callout box (aside)" aria-expanded={toneMenu} aria-haspopup="true" onclick={() => (toneMenu = !toneMenu)}>Callout ▾</button>
					{#if toneMenu}
						<span class="menu panel" role="group" aria-label="Callout tone">
							{#each TONES as t (t.id)}
								<button type="button" class="tone tone-{t.id}" onclick={() => ((toneMenu = false), run((s) => md.container(s, 'callout', `${t.id} ${t.label}`, 'Callout text')))}>{t.label}</button>
							{/each}
						</span>
					{/if}
				</span>
				<button type="button" title="Spoiler: hidden until the reader clicks" onclick={() => run((s) => md.container(s, 'spoiler', 'Reveal', 'Hidden text'))}>Spoiler</button>
				<button type="button" title="Collapsible section" onclick={() => run((s) => md.container(s, 'details', 'More', 'Folded text'))}>Fold</button>
				<button type="button" title="GM secret: players never receive it" onclick={() => run((s) => md.container(s, 'secret', '', 'Only you can see this'))}>Secret</button>
				<button type="button" title="Two columns" onclick={() => run(md.columns)}>Columns</button>
				{#if uploadAction}
					<button type="button" title="Picture with a caption, beside the text or across it (or paste or drop one into the text)" onclick={() => openPicture('image')}>Picture</button>
					<button type="button" title="Video from your device, played in the text (or drop one into the text)" onclick={() => openPicture('video')}>Video</button>
					<button type="button" title="Audio from your device, played in the text (or drop one into the text)" onclick={() => openPicture('audio')}>Audio</button>
				{/if}
				<button type="button" title="Infobox: facts, a picture or links in a box beside the text" onclick={openInfobox}>Infobox</button>
				<button type="button" title="Table" onclick={() => run((s) => md.insertBlock(s, '| Name | Notes |\n| --- | --- |\n| One | Two |', 2, 6))}>Table</button>
				<button type="button" title="Code block" onclick={() => run((s) => md.container(s, '```', '', 'code', '```'))}>Code</button>
				<button type="button" title="Divider" onclick={() => run((s) => md.insertBlock(s, '---', 3))}>―</button>
			</div>
			<div class="grp" role="group" aria-label="Alignment">
				{#each ALIGN_BTNS as a (a.label)}
					<button type="button" title={a.label} aria-label={a.label} onclick={() => run((s) => md.align(s, a.value))}>
						<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d={a.d} stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none" /></svg>
					</button>
				{/each}
			</div>
		</div>
		<div class="md-views" role="group" aria-label="Editor layout">
			<button type="button" aria-pressed={view === 'write'} onclick={() => setView('write')}>Write</button>
			<button type="button" class="split-btn" aria-pressed={view === 'split'} onclick={() => setView('split')}>Split</button>
			<button type="button" aria-pressed={view === 'preview'} onclick={() => setView('preview')}>Preview</button>
		</div>
	</div>

	<div class="md-panes">
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="md-src" class:dropping hidden={view === 'preview'} {onpaste} {ondragover} ondragleave={() => (dropping = false)} {ondrop}>
			<MentionInput {id} {name} bind:value bind:textarea={ta} {entries} {label} {describedby} rows={16} class="md-ta" {onkeys} />
		</div>
		{#if view !== 'write'}
			<div class="md-preview lore" aria-label="Preview" aria-live="off">
				{#if preview.length}<RichText body={preview} />{:else}<p class="empty">Nothing to preview yet.</p>{/if}
			</div>
		{/if}
	</div>

	{#if linkCheck.ambiguous.length || linkCheck.unresolved.length}
		<div class="md-links" role="status">
			{#each linkCheck.ambiguous as a (a.name)}
				<div class="ambiguous">
					<p><strong>“{a.name}”</strong> is the name of {a.candidates.length} entries. Pick the one this link means:</p>
					<ul>
						{#each a.candidates as c (c.id)}
							<li>
								<button type="button" class="pick" onclick={() => choose(a, c.slug!)}>
									<span class="n">{c.name}</span>
									<span class="p">{c.path || 'World'}</span>
									<code>{c.slug}</code>
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
			{#if linkCheck.unresolved.length}
				<p class="unresolved">No entry matches {#each linkCheck.unresolved as u, i (u)}{i ? ', ' : ''}<code>(({u}))</code>{/each}. It stays as plain text until an entry has that name.</p>
			{/if}
		</div>
	{/if}

	<div class="md-foot">
		<span>{words} {words === 1 ? 'word' : 'words'} · Markdown{uploadAction ? ' · paste or drop images, video or audio into the text' : ''}</span>
		{#if uploadStatus}<span role="status">{uploadStatus}</span>{/if}
		<button type="button" class="linkish" aria-expanded={guide} onclick={() => (guide = !guide)}>{guide ? 'Hide' : 'Show'} formatting guide</button>
	</div>
	{#if guide}<MarkdownGuide />{/if}
</div>

{#if picture && picture.kind !== 'image'}
	{#key picture}
		<MediaEditor kind={picture.kind} media={picture.image} {slug} {render} onSave={savePicture} onRemove={removePicture} onClose={() => (picture = null)} />
	{/key}
{:else if picture && uploadAction}
	{#key picture}
		<PictureEditor
			image={picture.image}
			{uploadAction}
			{render}
			onSave={savePicture}
			onRemove={removePicture}
			onClose={() => (picture = null)}
		/>
	{/key}
{/if}

{#if infobox}
	{#key infobox}
		<InfoboxEditor
			box={infobox.box}
			{subject}
			{entries}
			{uploadAction}
			{render}
			assetBase="/c/{slug}/theme-assets"
			onSave={saveInfobox}
			onRemove={removeInfobox}
			onAnother={() => (infobox = { box: null, at: null })}
			onClose={() => (infobox = null)}
		/>
	{/key}
{/if}

<style>
	.md-links {
		padding: 0.5rem 0.75rem;
		border-top: var(--border-w, 1px) solid var(--rule);
		background: var(--surface-2);
		font-size: 0.9rem;
	}
	.md-links p {
		margin: 0 0 0.35rem;
	}
	.md-links ul {
		list-style: none;
		margin: 0 0 0.5rem;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.md-links .pick {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.2rem 0.5rem;
		padding: 0.3rem 0.6rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink);
		cursor: pointer;
		text-align: left;
	}
	.md-links .pick:hover,
	.md-links .pick:focus-visible {
		border-color: var(--accent);
	}
	.md-links .n {
		font-weight: 700;
	}
	.md-links .p {
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	.md-links .unresolved {
		color: var(--ink-2, var(--ink-3));
		margin: 0;
	}
	.md-editor {
		display: flex;
		flex-direction: column;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		min-width: 0;
	}
	.md-bar {
		position: sticky;
		top: 0;
		z-index: 5;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		justify-content: space-between;
		align-items: center;
		padding: 0.35rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		background: var(--surface-2);
		border-radius: var(--radius-sm) var(--radius-sm) 0 0;
	}
	.md-tools {
		flex: 1 1 30rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		min-width: 0;
	}
	.md-bar svg {
		display: block;
		margin: auto;
	}
	.grp {
		display: flex;
		flex-wrap: wrap;
		gap: 2px;
	}
	.grp + .grp {
		padding-left: 0.5rem;
		border-left: 1px solid var(--rule);
	}
	.md-bar button {
		min-height: 2rem;
		min-width: 2rem;
		padding: 0.15rem 0.45rem;
		border: 1px solid transparent;
		border-radius: 6px;
		background: transparent;
		color: var(--ink);
		font: 600 0.8125rem/1 var(--font-ui);
		cursor: pointer;
		white-space: nowrap;
	}
	.md-bar button:hover {
		background: var(--surface);
		border-color: var(--rule);
	}
	.md-bar button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.serif {
		font-family: Georgia, serif;
	}
	.hl {
		background: color-mix(in srgb, var(--highlight, #f2d257) 32%, transparent);
		padding: 0 0.2em;
	}
	.md-bar code {
		font-size: 0.75rem;
		background: none;
	}
	.menu-wrap {
		position: relative;
	}
	.menu {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		z-index: 30;
		display: flex;
		flex-direction: column;
		min-width: 9rem;
		padding: 0.25rem;
	}
	.menu .tone {
		text-align: left;
		border-left: 4px solid var(--tc);
	}
	.tone-note {
		--tc: var(--accent);
	}
	.tone-lore {
		--tc: var(--secondary, var(--info));
	}
	.tone-warning {
		--tc: var(--warn);
	}
	.tone-danger {
		--tc: var(--tone-rival);
	}
	.tone-success {
		--tc: var(--tone-ally);
	}
	.md-views {
		display: flex;
		border: 1px solid var(--rule);
		border-radius: 7px;
		overflow: hidden;
		margin-left: auto;
	}
	.md-views button {
		border-radius: 0;
	}
	.md-views button[aria-pressed='true'] {
		background: var(--accent-fill);
		color: var(--on-accent, #fff);
	}
	.md-panes {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		min-height: 18rem;
	}
	.view-split .md-panes {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	}
	.md-src {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.md-src[hidden] {
		display: none;
	}
	.md-src.dropping {
		outline: 2px dashed var(--accent);
		outline-offset: -4px;
		background: color-mix(in srgb, var(--accent) 6%, transparent);
	}
	.md-src :global(.mention) {
		flex: 1;
		display: flex;
	}
	.md-src :global(.md-ta) {
		flex: 1;
		width: 100%;
		min-height: 18rem;
		max-height: 75vh;
		field-sizing: content;
		resize: vertical;
		border: 0;
		border-radius: 0;
		padding: 0.8rem 0.9rem;
		background: transparent;
		font-family: ui-monospace, 'SF Mono', 'Cascadia Code', Consolas, monospace;
		font-size: 0.875rem;
		line-height: 1.6;
		tab-size: 2;
	}
	.md-src :global(.md-ta:focus) {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.md-preview {
		min-width: 0;
		max-height: 75vh;
		overflow: auto;
		padding: 0.8rem 1rem;
	}
	.view-split .md-preview {
		border-left: var(--border-w, 1px) solid var(--rule);
		background: var(--bg, var(--surface));
	}
	.empty {
		color: var(--ink-3);
		font-style: italic;
	}
	.md-foot {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
		align-items: center;
		padding: 0.35rem 0.7rem;
		border-top: var(--border-w, 1px) solid var(--rule);
		font: 0.8125rem var(--font-ui);
		color: var(--ink-3);
	}
	.linkish {
		margin-left: auto;
		border: 0;
		background: none;
		padding: 0.2rem 0;
		color: var(--link, var(--accent));
		font: inherit;
		cursor: pointer;
	}
	@media (max-width: 800px) {
		.md-bar {
			position: static;
		}
		.split-btn {
			display: none;
		}
		.view-split .md-panes {
			grid-template-columns: minmax(0, 1fr);
		}
		.view-split .md-preview {
			border-left: 0;
			border-top: var(--border-w, 1px) solid var(--rule);
		}
		.md-tools {
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: thin;
		}
		.grp {
			flex-wrap: nowrap;
		}
		.menu-wrap {
			position: static;
		}
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.md-bar {
			position: sticky;
			top: calc(var(--header-h) + env(safe-area-inset-top));
			flex-wrap: nowrap;
			padding: 0.25rem 0 0.25rem 0.5rem;
			border-radius: 0;
		}
		/* the tools scroll sideways; Write and Preview stay put */
		.md-tools {
			flex: 1 1 0;
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
			mask-image: linear-gradient(to right, #000 calc(100% - 1.5rem), transparent);
		}
		.grp {
			flex-wrap: nowrap;
		}
		.md-bar button {
			min-width: 2.75rem;
			min-height: 2.75rem;
			font-size: 0.875rem;
		}
		.md-views {
			flex: none;
			margin-right: 0.5rem;
		}
		.split-btn {
			display: none;
		}
		.menu-wrap {
			position: static;
		}
		.md-panes,
		.md-src :global(.md-ta) {
			min-height: 50dvh;
		}
		/* the page scrolls, not a box inside it */
		.md-src :global(.md-ta),
		.md-preview {
			max-height: none;
			resize: none;
		}
		.md-src :global(.md-ta) {
			font-family: var(--font-lore);
			font-size: 1.0625rem;
			padding: 0.9rem 1rem;
		}
		.md-src :global(.md-ta:focus) {
			outline: 0;
		}
	}
	@media (min-width: 560px) and (max-width: 960px) and (max-height: 500px) {
		.md-bar {
			top: 0;
		}
	}
</style>
