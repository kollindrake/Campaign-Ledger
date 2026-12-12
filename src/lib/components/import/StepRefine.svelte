<script lang="ts">
	import { tick } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Modal from '#lib/components/relations/Modal.svelte';
	import { mappedFields } from '#lib/import/mapping';
	import { isModified, type DraftRecord } from '#lib/import/records';
	import type { ImportField } from '#lib/import/schema';
	import type { Issue } from '#lib/import/validate';
	import CleanupPanel from './CleanupPanel.svelte';
	import type { Filter, Wizard } from './wizard.svelte';

	// Step 4: the records as a spreadsheet. Only the rows on screen are drawn,
	// so tens of thousands of records scroll smoothly. Every edit is one
	// undoable step; each changed cell remembers what the file said.
	//
	// Keys: arrows move, Enter or F2 edits (Shift+Enter for a new line in long
	// text), Escape cancels, Tab moves right, Delete clears, Ctrl+Z / Ctrl+Y
	// undo and redo, Ctrl+C / Ctrl+V copy and paste blocks of cells (to and
	// from other spreadsheets), Shift+click or Shift+arrows select a block.
	let { w }: { w: Wizard } = $props();

	const ROW = 32;

	// ---------- columns ----------
	const columns = $derived.by(() => {
		const used = mappedFields(w.mapping);
		const withValues = new Set<string>();
		for (const r of w.records) for (const k in r.values) if (r.values[k]) withValues.add(k);
		return w.fields.filter((f) => used.has(f.key) || f.required || withValues.has(f.key));
	});
	let widths = $state<Record<string, number>>({});
	const widthOf = (f: ImportField) => widths[f.key] ?? (f.type === 'markdown' ? 320 : f.key === 'name' ? 220 : f.type === 'text' || f.type === 'directory' || f.type === 'references' ? 190 : 140);

	function startResize(e: PointerEvent, f: ImportField) {
		e.preventDefault();
		e.stopPropagation();
		const x0 = e.clientX;
		const w0 = widthOf(f);
		const move = (ev: PointerEvent) => (widths[f.key] = Math.max(60, Math.min(900, w0 + ev.clientX - x0)));
		const up = () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
	}

	// ---------- filtering, search, sort ----------
	let filter = $state<Filter>('all');
	let code = $state('');
	let codeLabel = $state('');
	let search = $state('');
	let showColFilters = $state(false);
	let colFilters = $state<Record<string, string>>({});
	let sort = $state<{ key: string; dir: 1 | -1 } | null>(null);
	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

	const view = $derived.by(() => {
		void w.analysis;
		const q = search.trim().toLocaleLowerCase();
		const cf = Object.entries(colFilters)
			.map(([k, v]) => [k, v.trim().toLocaleLowerCase()] as const)
			.filter(([, v]) => v);
		let list = w.records.filter((r) => {
			if (!w.matches(r, filter, code)) return false;
			if (q && !Object.values(r.values).some((v) => v.toLocaleLowerCase().includes(q))) return false;
			for (const [k, v] of cf) {
				const cell = (r.values[k] ?? '').toLocaleLowerCase();
				if (v === '(empty)' ? cell.trim() !== '' : !cell.includes(v)) return false;
			}
			return true;
		});
		if (sort) {
			const { key, dir } = sort;
			const rank = { error: 0, duplicate: 1, warning: 2, valid: 3, excluded: 4 };
			const val = (r: DraftRecord) => (key === '#row' ? String(r.row || 1e9) : key === '#status' ? String(rank[w.info(r.rid)?.status ?? 'valid']) : (r.values[key] ?? ''));
			list = list.slice().sort((a, b) => dir * collator.compare(val(a), val(b)));
		}
		return list;
	});
	const filtered = $derived(filter !== 'all' || !!code || !!search.trim() || Object.values(colFilters).some((v) => v.trim()));

	function sortBy(key: string) {
		sort = sort?.key !== key ? { key, dir: 1 } : sort.dir === 1 ? { key, dir: -1 } : null;
	}
	function setFilter(f: Filter) {
		filter = filter === f && f !== 'all' ? 'all' : f;
		if (f === 'all') {
			code = '';
			search = '';
			colFilters = {};
		}
		scroller?.scrollTo({ top: 0 });
	}
	function identify(c: string, label: string) {
		code = c;
		codeLabel = label;
		filter = 'all';
		scroller?.scrollTo({ top: 0 });
	}

	// ---------- virtual scrolling ----------
	let scroller = $state<HTMLDivElement>();
	let scrollTop = $state(0);
	let viewport = $state(600);
	const first = $derived(Math.max(0, Math.floor(scrollTop / ROW) - 8));
	const last = $derived(Math.min(view.length, Math.ceil((scrollTop + viewport) / ROW) + 8));
	const visible = $derived(view.slice(first, last));

	// ---------- selection ----------
	let selected = $state.raw<Set<string>>(new Set());
	let active = $state<{ rid: string; key: string } | null>(null);
	let anchor = $state<{ rid: string; key: string } | null>(null);
	const viewIndex = $derived(new Map(view.map((r, i) => [r.rid, i])));
	const colIndex = $derived(new Map(columns.map((f, i) => [f.key, i])));

	const range = $derived.by(() => {
		if (!active) return null;
		const a = anchor ?? active;
		const r1 = viewIndex.get(a.rid);
		const r2 = viewIndex.get(active.rid);
		const c1 = colIndex.get(a.key);
		const c2 = colIndex.get(active.key);
		if (r1 === undefined || r2 === undefined || c1 === undefined || c2 === undefined) return null;
		return { top: Math.min(r1, r2), bottom: Math.max(r1, r2), left: Math.min(c1, c2), right: Math.max(c1, c2) };
	});
	const rangeCells = $derived.by(() => {
		if (!range) return null;
		const out: Record<string, string[]> = {};
		const keys = columns.slice(range.left, range.right + 1).map((f) => f.key);
		for (let i = range.top; i <= range.bottom; i++) out[view[i].rid] = keys;
		return out;
	});
	const inRange = (rid: string, key: string) => {
		if (!range) return false;
		const r = viewIndex.get(rid)!;
		const c = colIndex.get(key)!;
		return r >= range.top && r <= range.bottom && c >= range.left && c <= range.right;
	};

	const allShownSelected = $derived(view.length > 0 && view.every((r) => selected.has(r.rid)));
	function toggleAll() {
		const next = new Set(selected);
		if (allShownSelected) for (const r of view) next.delete(r.rid);
		else for (const r of view) next.add(r.rid);
		selected = next;
	}
	function toggleRow(rid: string, e: MouseEvent) {
		const next = new Set(selected);
		if (e.shiftKey && lastToggled && viewIndex.has(lastToggled)) {
			const a = viewIndex.get(lastToggled)!;
			const b = viewIndex.get(rid)!;
			const on = !selected.has(rid);
			for (let i = Math.min(a, b); i <= Math.max(a, b); i++) on ? next.add(view[i].rid) : next.delete(view[i].rid);
		} else if (next.has(rid)) next.delete(rid);
		else next.add(rid);
		lastToggled = rid;
		selected = next;
	}
	let lastToggled: string | null = null;

	function pick(rid: string, key: string, e: MouseEvent) {
		if ((e.target as HTMLElement).closest('.editor')) return;
		if (editing) commitEdit();
		if (e.shiftKey && active) active = { rid, key };
		else {
			active = { rid, key };
			anchor = null;
		}
		scroller?.focus({ preventScroll: true });
	}

	async function reveal() {
		if (!active || !scroller) return;
		const i = viewIndex.get(active.rid);
		if (i === undefined) return;
		const head = 34;
		const top = i * ROW;
		if (top < scrollTop) scroller.scrollTop = top;
		else if (top + ROW > scrollTop + viewport - head) scroller.scrollTop = top + ROW - viewport + head;
		await tick();
		scroller.querySelector<HTMLElement>(`[data-cell="${active.rid}:${active.key}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}

	function move(dr: number, dc: number, extend: boolean) {
		if (!active) {
			if (view.length && columns.length) active = { rid: view[0].rid, key: columns[0].key };
			return void reveal();
		}
		if (extend) anchor ??= { ...active };
		else anchor = null;
		const r = Math.max(0, Math.min(view.length - 1, (viewIndex.get(active.rid) ?? 0) + dr));
		const c = Math.max(0, Math.min(columns.length - 1, (colIndex.get(active.key) ?? 0) + dc));
		if (!view[r] || !columns[c]) return;
		active = { rid: view[r].rid, key: columns[c].key };
		void reveal();
	}

	// ---------- editing ----------
	let editing = $state<{ rid: string; key: string; value: string; multiline: boolean } | null>(null);

	function startEdit(initial?: string) {
		if (!active) return;
		const r = w.records.find((x) => x.rid === active!.rid);
		const f = columns.find((x) => x.key === active!.key);
		if (!r || !f) return;
		const value = initial ?? r.values[f.key] ?? '';
		editing = { rid: r.rid, key: f.key, value, multiline: f.type === 'markdown' || value.includes('\n') };
	}
	function commitEdit() {
		if (!editing) return;
		const { rid, key, value } = editing;
		editing = null;
		const r = w.records.find((x) => x.rid === rid);
		if (r && (r.values[key] ?? '') !== value) w.setCell(rid, key, value);
	}
	function cancelEdit() {
		editing = null;
		scroller?.focus({ preventScroll: true });
	}
	function editKey(e: KeyboardEvent) {
		e.stopPropagation();
		if (e.key === 'Escape') {
			e.preventDefault();
			cancelEdit();
		} else if (e.key === 'Enter') {
			// Shift+Enter (or Alt+Enter) starts a new line in long text
			if (editing?.multiline && (e.shiftKey || e.altKey)) return;
			e.preventDefault();
			commitEdit();
			scroller?.focus({ preventScroll: true });
			move(1, 0, false);
		} else if (e.key === 'Tab') {
			e.preventDefault();
			commitEdit();
			scroller?.focus({ preventScroll: true });
			move(0, e.shiftKey ? -1 : 1, false);
		}
	}
	function focusEditor(el: HTMLInputElement | HTMLTextAreaElement) {
		el.focus();
		const n = el.value.length;
		el.setSelectionRange(n, n);
	}

	function onKey(e: KeyboardEvent) {
		if (editing) return;
		const mod = e.ctrlKey || e.metaKey;
		if (mod && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			e.shiftKey ? w.redo() : w.undo();
			return;
		}
		if (mod && e.key.toLowerCase() === 'y') {
			e.preventDefault();
			w.redo();
			return;
		}
		if (mod && e.key.toLowerCase() === 'a') {
			e.preventDefault();
			if (view.length && columns.length) {
				anchor = { rid: view[0].rid, key: columns[0].key };
				active = { rid: view[view.length - 1].rid, key: columns[columns.length - 1].key };
			}
			return;
		}
		if (mod) return;
		const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
		if (arrows[e.key]) {
			e.preventDefault();
			move(arrows[e.key][0], arrows[e.key][1], e.shiftKey);
		} else if (e.key === 'PageDown' || e.key === 'PageUp') {
			e.preventDefault();
			move((e.key === 'PageDown' ? 1 : -1) * Math.max(1, Math.floor(viewport / ROW) - 2), 0, e.shiftKey);
		} else if (e.key === 'Tab' && active) {
			e.preventDefault();
			move(0, e.shiftKey ? -1 : 1, false);
		} else if ((e.key === 'Enter' || e.key === 'F2') && active) {
			e.preventDefault();
			startEdit();
		} else if ((e.key === 'Delete' || e.key === 'Backspace') && rangeCells) {
			e.preventDefault();
			clearCells(rangeCells);
		} else if (e.key === 'Escape') {
			anchor = null;
		} else if (active && e.key.length === 1 && !e.altKey) {
			e.preventDefault();
			startEdit(e.key);
		}
	}

	function clearCells(cells: Record<string, string[]>) {
		const changes: { rid: string; field: string; value: string }[] = [];
		const byRid = new Map(w.records.map((r) => [r.rid, r]));
		for (const [rid, keys] of Object.entries(cells)) for (const k of keys) if (byRid.get(rid)?.values[k]) changes.push({ rid, field: k, value: '' });
		w.setCells(changes);
	}

	// ---------- clipboard (tab-separated, like spreadsheets) ----------
	const tsvCell = (v: string) => (/[\t\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
	function onCopy(e: ClipboardEvent, cut = false) {
		if (editing || !range || !rangeCells) return;
		e.preventDefault();
		const keys = columns.slice(range.left, range.right + 1).map((f) => f.key);
		const lines = view.slice(range.top, range.bottom + 1).map((r) => keys.map((k) => tsvCell(r.values[k] ?? '')).join('\t'));
		e.clipboardData?.setData('text/plain', lines.join('\r\n'));
		if (cut) clearCells(rangeCells);
	}
	function parseTsv(text: string): string[][] {
		const rows: string[][] = [];
		let row: string[] = [];
		let cell = '';
		let quoted = false;
		for (let i = 0; i < text.length; i++) {
			const ch = text[i];
			if (quoted) {
				if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
				else if (ch === '"') quoted = false;
				else cell += ch;
			} else if (ch === '"' && cell === '') quoted = true;
			else if (ch === '\t') row.push(cell), (cell = '');
			else if (ch === '\n' || ch === '\r') {
				if (ch === '\r' && text[i + 1] === '\n') i++;
				row.push(cell);
				rows.push(row);
				row = [];
				cell = '';
			} else cell += ch;
		}
		if (cell !== '' || row.length) row.push(cell), rows.push(row);
		return rows;
	}
	function onPaste(e: ClipboardEvent) {
		if (editing || !active) return;
		const text = e.clipboardData?.getData('text/plain');
		if (text == null) return;
		e.preventDefault();
		const grid = parseTsv(text);
		const r0 = range?.top ?? viewIndex.get(active.rid) ?? 0;
		const c0 = range?.left ?? colIndex.get(active.key) ?? 0;
		const changes: { rid: string; field: string; value: string }[] = [];
		// one value pasted over a block fills the block
		if (grid.length === 1 && grid[0].length === 1 && rangeCells) {
			for (const [rid, keys] of Object.entries(rangeCells)) for (const k of keys) changes.push({ rid, field: k, value: grid[0][0] });
		} else
			grid.forEach((cells, i) =>
				cells.forEach((value, j) => {
					const r = view[r0 + i];
					const f = columns[c0 + j];
					if (r && f) changes.push({ rid: r.rid, field: f.key, value });
				})
			);
		w.setCells(changes);
	}

	// ---------- rows ----------
	const selectedList = $derived([...selected].filter((rid) => w.records.some((r) => r.rid === rid)));
	function addRow() {
		const rid = w.addRow(active?.rid);
		active = { rid, key: columns[0]?.key ?? 'name' };
		anchor = null;
		if (filter !== 'all' || code) setFilter('all');
		void tick().then(() => {
			void reveal();
			startEdit();
		});
	}
	function removeSelected() {
		w.removeRows(new Set(selectedList));
		selected = new Set();
		flash(`Removed ${selectedList.length} ${selectedList.length === 1 ? 'row' : 'rows'}. Undo brings them back.`);
	}
	function exclude(on: boolean) {
		w.setExcluded(new Set(selectedList), on);
	}
	function revertSelected() {
		w.revertRows(new Set(selectedList));
	}
	function resetAll() {
		w.resetAll();
		selected = new Set();
		flash('Every refinement was reset to the file’s values. Undo brings your changes back.');
	}
	let note = $state('');
	let noteTimer: ReturnType<typeof setTimeout>;
	function flash(s: string) {
		note = s;
		clearTimeout(noteTimer);
		noteTimer = setTimeout(() => (note = ''), 6000);
	}

	// ---------- issues ----------
	function cellIssues(rid: string, key: string): Issue[] {
		return w.info(rid)?.issues.filter((i) => i.field === key) ?? [];
	}
	function cellTip(r: DraftRecord, f: ImportField, issues: Issue[]) {
		const lines = issues.map((i) => `${i.level === 'error' ? 'Error' : 'Warning'}: ${i.message}${i.fix ? ` Suggestion: ${i.fix.label}.` : ''}`);
		const orig = r.original[f.key] ?? '';
		if (r.row > 0 && (r.values[f.key] ?? '') !== orig) lines.push(`Original: ${orig === '' ? '(empty)' : orig.length > 120 ? `${orig.slice(0, 120)}…` : orig}`);
		return lines.join('\n') || undefined;
	}

	function nextIssue() {
		const start = active ? (viewIndex.get(active.rid) ?? -1) : -1;
		const startCol = active ? (colIndex.get(active.key) ?? -1) : -1;
		for (let step = 0; step <= view.length; step++) {
			const i = (start + step + view.length) % view.length;
			const r = view[i];
			const iss = (w.info(r.rid)?.issues ?? []).filter((x) => x.field && colIndex.has(x.field));
			const cols = [...new Set(iss.map((x) => colIndex.get(x.field!)!))].sort((a, b) => a - b);
			const c = step === 0 ? cols.find((x) => x > startCol) : cols[0];
			if (c !== undefined) {
				active = { rid: r.rid, key: columns[c].key };
				anchor = null;
				void reveal();
				scroller?.focus({ preventScroll: true });
				return;
			}
		}
		flash('No issues left in the records shown.');
	}

	const suggestions = $derived.by(() => {
		const out: { rid: string; row: number; field: string; label: string; before: string; after: string; message: string }[] = [];
		for (const r of w.records) {
			if (r.excluded) continue;
			for (const i of w.info(r.rid)?.issues ?? []) if (i.fix && i.field) out.push({ rid: r.rid, row: r.row, field: i.field, label: i.fix.label, before: r.values[i.field] ?? '', after: i.fix.value, message: i.message });
		}
		return out;
	});
	let fixOpen = $state(false);
	let fixSkip = $state.raw<Set<number>>(new Set());
	function applyFixes() {
		const seen = new Set<string>();
		const changes = suggestions.filter((s, i) => !fixSkip.has(i) && !seen.has(s.rid + s.field) && seen.add(s.rid + s.field)).map((s) => ({ rid: s.rid, field: s.field, value: s.after }));
		w.setCells(changes);
		fixOpen = false;
		flash(`Applied ${changes.length} suggested ${changes.length === 1 ? 'fix' : 'fixes'}. Undo reverses them.`);
	}

	// ---------- inspector ----------
	const activeRecord = $derived(active ? w.records.find((r) => r.rid === active!.rid) : undefined);
	const activeField = $derived(active ? columns.find((f) => f.key === active!.key) : undefined);
	const activeIssues = $derived(active ? cellIssues(active.rid, active.key) : []);
	const recordIssues = $derived(active ? (w.info(active.rid)?.issues.filter((i) => !i.field || !colIndex.has(i.field)) ?? []) : []);

	let panel = $state(true);
	const counts = $derived(w.analysis?.counts);
	const counters: { f: Filter; label: string; n: () => number }[] = [
		{ f: 'all', label: 'Total', n: () => w.records.length },
		{ f: 'ready', label: 'Ready', n: () => counts?.ready ?? 0 },
		{ f: 'warning', label: 'Warnings', n: () => counts?.warnings ?? 0 },
		{ f: 'error', label: 'Errors', n: () => counts?.errors ?? 0 },
		{ f: 'duplicate', label: 'Potential duplicates', n: () => counts?.duplicates ?? 0 },
		{ f: 'modified', label: 'Modified', n: () => counts?.modified ?? 0 },
		{ f: 'excluded', label: 'Excluded', n: () => counts?.excluded ?? 0 }
	];
	const STATUS_ICON = { valid: 'circle-check', warning: 'triangle-alert', error: 'circle-x', duplicate: 'copy', excluded: 'eye-off' } as const;
	const STATUS_LABEL = { valid: 'Valid', warning: 'Warning', error: 'Error', duplicate: 'Duplicate', excluded: 'Excluded' } as const;
	const shown = (v: string) => v.replace(/\r?\n/g, ' ⏎ ');
	const n = (x: number) => x.toLocaleString('en');
</script>

<div class="refine" class:with-panel={panel}>
	<div class="counters" role="toolbar" aria-label="Filter by status">
		{#each counters as c (c.f)}
			<button type="button" class="counter {c.f}" aria-pressed={filter === c.f && (c.f !== 'all' || (!code && !filtered))} onclick={() => setFilter(c.f)}>
				<span class="num">{n(c.n())}</span>
				<span class="lab">{c.label}</span>
			</button>
		{/each}
	</div>

	<div class="toolbar" role="toolbar" aria-label="Table tools">
		<label class="search">
			<Icon name="search" size="sm" />
			<input type="search" placeholder="Search records" bind:value={search} aria-label="Search records" />
		</label>
		<span class="group">
			<button type="button" class="btn small ghost" onclick={() => w.undo()} disabled={!w.canUndo} data-tip="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo-2" size="sm" /></button>
			<button type="button" class="btn small ghost" onclick={() => w.redo()} disabled={!w.canRedo} data-tip="Redo (Ctrl+Y)" aria-label="Redo"><Icon name="redo-2" size="sm" /></button>
		</span>
		<span class="group">
			<button type="button" class="btn small ghost" onclick={addRow} data-tip="Add a record below the selected cell"><Icon name="plus" size="sm" /> Row</button>
			<button type="button" class="btn small ghost" onclick={() => (showColFilters = !showColFilters)} aria-pressed={showColFilters} data-tip="Filter by column (type (empty) for empty cells)" aria-label="Column filters"><Icon name="list-filter" size="sm" /></button>
		</span>
		{#if selectedList.length}
			<span class="group sel">
				<span class="count">{n(selectedList.length)} selected</span>
				<button type="button" class="btn small ghost" onclick={() => exclude(true)} data-tip="Leave these records out of the import"><Icon name="eye-off" size="sm" /> Exclude</button>
				<button type="button" class="btn small ghost" onclick={() => exclude(false)}><Icon name="eye" size="sm" /> Include</button>
				<button type="button" class="btn small ghost" onclick={revertSelected} data-tip="Put back the file’s values"><Icon name="rotate-ccw" size="sm" /> Revert</button>
				<button type="button" class="btn small ghost danger" onclick={removeSelected} data-tip="Remove these rows (undo brings them back)"><Icon name="trash" size="sm" /> Remove</button>
			</span>
		{/if}
		<span class="group end">
			<button type="button" class="btn small ghost" onclick={nextIssue} data-tip="Jump to the next cell with a problem"><Icon name="skip-forward" size="sm" /> Next issue</button>
			<button type="button" class="btn small ghost" onclick={() => ((fixSkip = new Set()), (fixOpen = true))} disabled={!suggestions.length} data-tip="Review and apply the suggested corrections"><Icon name="wand-sparkles" size="sm" /> Fix suggested ({n(suggestions.length)})</button>
			<button type="button" class="btn small ghost" onclick={resetAll} data-tip="Go back to the file’s values (undoable)"><Icon name="eraser" size="sm" /> Reset all</button>
			<button type="button" class="btn small ghost" onclick={() => (panel = !panel)} aria-pressed={panel} data-tip="Data cleanup tools" aria-label="Data cleanup tools"><Icon name="panel-right" size="sm" /></button>
		</span>
	</div>

	{#if code || note}
		<div class="notes">
			{#if code}
				<span class="chip">Showing: {codeLabel} <button type="button" class="x" aria-label="Clear" onclick={() => (code = '')}><Icon name="x" size={12} /></button></span>
			{/if}
			{#if note}<span role="status">{note}</span>{/if}
		</div>
	{/if}

	<div class="inspector" aria-live="polite">
		{#if activeRecord && activeField}
			<span class="loc">{activeRecord.row ? `Row ${activeRecord.row}` : 'New row'} · {activeField.label}{activeField.required ? ' (required)' : ''}</span>
			<span class="val" class:empty={!activeRecord.values[activeField.key]}>{shown(activeRecord.values[activeField.key] || '(empty)')}</span>
			{#if activeRecord.row > 0 && (activeRecord.values[activeField.key] ?? '') !== (activeRecord.original[activeField.key] ?? '')}
				<span class="orig">was <del>{shown(activeRecord.original[activeField.key] || '(empty)')}</del></span>
				<button type="button" class="btn small ghost" onclick={() => w.revertCell(activeRecord.rid, activeField.key)}><Icon name="rotate-ccw" size="sm" /> Revert</button>
			{/if}
			{#each [...activeIssues, ...recordIssues] as i (i.code + i.message)}
				<span class="issue {i.level}">
					{i.message}
					{#if i.fix && i.field}
						<button type="button" class="btn small" onclick={() => w.setCell(activeRecord.rid, i.field!, i.fix!.value)}>{i.fix.label}</button>
					{/if}
				</span>
			{/each}
		{:else}
			<span class="loc">Select a cell to see its details. Double-click or press Enter to edit.</span>
		{/if}
	</div>

	<div class="work">
		<div
			class="scroller"
			bind:this={scroller}
			bind:clientHeight={viewport}
			onscroll={(e) => (scrollTop = (e.currentTarget as HTMLElement).scrollTop)}
			onkeydown={onKey}
			oncopy={(e) => onCopy(e)}
			oncut={(e) => onCopy(e, true)}
			onpaste={onPaste}
			tabindex="0"
			role="grid"
			aria-label="Records to import"
			aria-rowcount={view.length + 1}
			aria-multiselectable="true"
		>
			<table style:width="{92 + columns.reduce((s, f) => s + widthOf(f), 0)}px">
				<colgroup>
					<col style:width="32px" />
					<col style:width="60px" />
					{#each columns as f (f.key)}<col style:width="{widthOf(f)}px" />{/each}
				</colgroup>
				<thead>
					<tr>
						<th class="sel"><input type="checkbox" checked={allShownSelected} onchange={toggleAll} aria-label="Select every record shown" /></th>
						<th class="rowh">
							<button type="button" class="sort" onclick={() => sortBy('#status')} data-tip="Sort by status (problems first)">#{#if sort?.key === '#status'}<Icon name={sort.dir === 1 ? 'chevron-up' : 'chevron-down'} size={12} />{/if}</button>
						</th>
						{#each columns as f (f.key)}
							<th aria-sort={sort?.key === f.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
								<button type="button" class="sort" onclick={() => sortBy(f.key)} data-tip={f.help || undefined}>
									<span class="lbl">{f.label}{#if f.required}<span class="req" aria-label="required">*</span>{/if}</span>
									{#if sort?.key === f.key}<Icon name={sort.dir === 1 ? 'chevron-up' : 'chevron-down'} size={12} />{/if}
								</button>
								<span class="grip" role="separator" aria-orientation="vertical" aria-label="Resize {f.label}" onpointerdown={(e) => startResize(e, f)}></span>
							</th>
						{/each}
					</tr>
					{#if showColFilters}
						<tr class="filters">
							<th></th>
							<th></th>
							{#each columns as f (f.key)}
								<th><input type="text" placeholder="Filter" bind:value={colFilters[f.key]} aria-label="Filter {f.label}" /></th>
							{/each}
						</tr>
					{/if}
				</thead>
				<tbody>
					{#if first > 0}<tr class="spacer" style:height="{first * ROW}px"><td colspan={columns.length + 2}></td></tr>{/if}
					{#each visible as r (r.rid)}
						{@const info = w.info(r.rid)}
						{@const status = r.excluded ? 'excluded' : (info?.status ?? 'valid')}
						<tr class="rec {status}" class:picked={selected.has(r.rid)} class:excluded={r.excluded}>
							<td class="sel"><input type="checkbox" checked={selected.has(r.rid)} onclick={(e) => toggleRow(r.rid, e)} aria-label="Select row {r.row || 'new'}" /></td>
							<td class="rowh" data-tip="{STATUS_LABEL[status]}{info?.issues.length ? ` · ${info.issues.length} ${info.issues.length === 1 ? 'issue' : 'issues'}` : ''}{info?.dup?.existing.length ? ` · looks like ${info.dup.existing[0].record.name}` : ''}">
								<span class="rh"><Icon name={STATUS_ICON[status]} size={13} /><span>{r.row || '+'}</span></span>
							</td>
							{#each columns as f (f.key)}
								{@const iss = info && !r.excluded ? info.issues.filter((i) => i.field === f.key) : []}
								{@const level = iss.some((i) => i.level === 'error') ? 'err' : iss.length ? 'warn' : ''}
								{@const mod = r.row > 0 && (r.values[f.key] ?? '') !== (r.original[f.key] ?? '')}
								{@const isActive = active?.rid === r.rid && active?.key === f.key}
								<td
									class="cell {level}"
									class:mod
									class:active={isActive}
									class:inrange={!isActive && inRange(r.rid, f.key)}
									data-cell="{r.rid}:{f.key}"
									data-tip={cellTip(r, f, iss)}
									onmousedown={(e) => pick(r.rid, f.key, e)}
									ondblclick={() => startEdit()}
									role="gridcell"
									aria-selected={isActive}
								>
									{#if editing && editing.rid === r.rid && editing.key === f.key}
										{#if editing.multiline}
											<textarea class="editor tall" bind:value={editing.value} onkeydown={editKey} onblur={commitEdit} use:focusEditor aria-label={f.label}></textarea>
										{:else}
											<input class="editor" type="text" bind:value={editing.value} onkeydown={editKey} onblur={commitEdit} use:focusEditor aria-label={f.label} />
										{/if}
									{:else}
										{shown(r.values[f.key] ?? '')}
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
					{#if last < view.length}<tr class="spacer" style:height="{(view.length - last) * ROW}px"><td colspan={columns.length + 2}></td></tr>{/if}
				</tbody>
			</table>
			{#if !view.length}
				<p class="empty">{w.records.length ? 'No records match.' : 'No records. Add a row or go back and choose another file.'}</p>
			{/if}
		</div>

		{#if panel}
			<CleanupPanel
				{w}
				{columns}
				selectedRids={selectedList}
				cells={rangeCells}
				activeKey={active?.key ?? null}
				viewRids={view.map((r) => r.rid)}
				{filtered}
				onidentify={identify}
				onclose={() => (panel = false)}
			/>
		{/if}
	</div>
</div>

<Modal open={fixOpen} title="Fix suggested issues" onClose={() => (fixOpen = false)}>
	<p class="mhelp">{n(suggestions.length - fixSkip.size)} of {n(suggestions.length)} corrections will be applied. Untick any you don’t want. Undo reverses them all.</p>
	<ul class="fixes">
		{#each suggestions.slice(0, 300) as s, i (s.rid + s.field + i)}
			<li>
				<label>
					<input
						type="checkbox"
						checked={!fixSkip.has(i)}
						onchange={() => {
							const next = new Set(fixSkip);
							if (next.has(i)) next.delete(i);
							else next.add(i);
							fixSkip = next;
						}}
					/>
					<span class="where">Row {s.row || 'new'} · {columns.find((f) => f.key === s.field)?.label ?? s.field}</span>
					<span class="what"><del>{s.before || '(empty)'}</del> → <ins>{s.after || '(empty)'}</ins></span>
					<span class="why">{s.label}</span>
				</label>
			</li>
		{/each}
	</ul>
	{#if suggestions.length > 300}<p class="mhelp">and {n(suggestions.length - 300)} more of the same kinds.</p>{/if}
	<div class="mactions">
		<button type="button" class="btn primary" onclick={applyFixes} disabled={suggestions.length === fixSkip.size}>Apply {n(suggestions.length - fixSkip.size)} {suggestions.length - fixSkip.size === 1 ? 'fix' : 'fixes'}</button>
		<button type="button" class="btn" onclick={() => (fixOpen = false)}>Cancel</button>
	</div>
</Modal>

<style>
	.refine {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		font-size: 0.8125rem;
	}
	.counters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.counter {
		display: inline-flex;
		align-items: baseline;
		gap: 0.35rem;
		padding: 0.25rem 0.6rem;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background: var(--surface);
		color: var(--ink-2);
		font: inherit;
		cursor: pointer;
	}
	.counter .num {
		font-weight: 700;
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}
	.counter[aria-pressed='true'] {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.counter.error .num {
		color: var(--imp-error);
	}
	.counter.warning .num {
		color: var(--imp-warn);
	}
	.counter.ready .num {
		color: var(--imp-valid);
	}
	.counter.duplicate .num {
		color: var(--imp-dup);
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem 0.6rem;
	}
	.group {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
	}
	.group.end {
		margin-left: auto;
	}
	.sel .count {
		margin-right: 0.3rem;
		font-weight: 600;
	}
	.danger {
		color: var(--imp-error);
	}
	.search {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0 0.5rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 6px);
		background: var(--surface);
		color: var(--ink-3);
	}
	.search input {
		border: 0;
		background: none;
		min-height: 2rem;
		width: 12rem;
		color: var(--ink);
		outline: none;
	}
	.notes {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		color: var(--ink-2);
	}
	.chip .x {
		border: 0;
		background: none;
		padding: 0;
		cursor: pointer;
		color: inherit;
		vertical-align: middle;
	}
	.inspector {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.75rem;
		min-height: 2.1rem;
		padding: 0.3rem 0.6rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 6px);
		background: var(--surface);
	}
	.inspector .loc {
		color: var(--ink-3);
		font-weight: 600;
	}
	.inspector .val {
		max-width: 40rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.inspector .empty {
		color: var(--ink-3);
	}
	.orig {
		color: var(--ink-3);
	}
	.issue {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	.issue.error {
		color: var(--imp-error);
	}
	.issue.warning {
		color: var(--imp-warn);
	}
	.work {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.75rem;
		align-items: stretch;
	}
	.with-panel .work {
		grid-template-columns: minmax(0, 1fr) 18rem;
	}
	.work :global(.cleanup) {
		max-height: calc(100vh - 16rem);
		position: sticky;
		top: 0.5rem;
	}
	.scroller {
		position: relative;
		height: calc(100vh - 19rem);
		min-height: 20rem;
		overflow: auto;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 6px);
		background: var(--surface);
		outline: none;
	}
	:global(.importer.fullscreen) .scroller {
		height: calc(100vh - 15rem);
	}
	.scroller:focus-visible {
		box-shadow: 0 0 0 2px var(--accent-soft);
	}
	table {
		table-layout: fixed;
		border-collapse: separate;
		border-spacing: 0;
		min-width: 100%;
	}
	thead th {
		position: sticky;
		top: 0;
		z-index: 2;
		height: 34px;
		padding: 0;
		background: var(--surface-2);
		border-bottom: 1px solid var(--rule-strong);
		border-right: 1px solid var(--rule);
		text-align: left;
		font-size: 0.75rem;
	}
	thead tr.filters th {
		top: 34px;
		height: 30px;
		padding: 2px 4px;
	}
	.filters input {
		width: 100%;
		min-height: 0;
		height: 24px;
		font-size: 0.75rem;
		padding: 0 0.3rem;
	}
	.sort {
		display: flex;
		align-items: center;
		gap: 0.2rem;
		width: 100%;
		height: 100%;
		padding: 0 0.45rem;
		border: 0;
		background: none;
		font: inherit;
		font-weight: 700;
		color: var(--ink-2);
		cursor: pointer;
		text-align: left;
	}
	.sort .lbl {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.req {
		color: var(--imp-error);
		margin-left: 0.15rem;
	}
	th {
		position: relative;
	}
	.grip {
		position: absolute;
		top: 0;
		right: -3px;
		width: 6px;
		height: 100%;
		cursor: col-resize;
		z-index: 3;
	}
	.grip:hover {
		background: var(--accent-soft);
	}
	td {
		height: 32px;
		max-height: 32px;
		padding: 0 0.45rem;
		border-bottom: 1px solid var(--rule);
		border-right: 1px solid var(--rule);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		vertical-align: middle;
	}
	td.sel,
	th.sel {
		text-align: center;
		padding: 0;
	}
	td.rowh {
		color: var(--ink-3);
		font-variant-numeric: tabular-nums;
		font-size: 0.75rem;
		padding: 0 0.3rem;
	}
	.rh {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}
	tr.error td.rowh {
		color: var(--imp-error);
	}
	tr.warning td.rowh {
		color: var(--imp-warn);
	}
	tr.valid td.rowh :global(svg) {
		color: var(--imp-valid);
	}
	tr.duplicate td.rowh {
		color: var(--imp-dup);
	}
	tr.excluded td {
		color: var(--imp-excluded);
		text-decoration: line-through;
		text-decoration-color: color-mix(in srgb, var(--ink-3) 50%, transparent);
	}
	tr.picked td {
		background: color-mix(in srgb, var(--accent-soft) 55%, transparent);
	}
	.cell {
		cursor: cell;
		position: relative;
	}
	.cell.err {
		background: color-mix(in srgb, var(--imp-error) 13%, transparent);
		box-shadow: inset 3px 0 0 var(--imp-error);
	}
	.cell.warn {
		background: color-mix(in srgb, var(--imp-warn) 12%, transparent);
		box-shadow: inset 3px 0 0 var(--imp-warn);
	}
	.cell.mod::after {
		content: '';
		position: absolute;
		top: 0;
		right: 0;
		border: 4px solid transparent;
		border-top-color: var(--accent);
		border-right-color: var(--accent);
	}
	.cell.inrange {
		background: color-mix(in srgb, var(--accent) 14%, transparent);
	}
	.cell.active {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.editor {
		width: 100%;
		height: 28px;
		min-height: 0;
		margin: 0 -0.3rem;
		padding: 0 0.3rem;
		border: 0;
		font: inherit;
		background: var(--paper);
		color: var(--ink);
	}
	.editor.tall {
		position: absolute;
		z-index: 4;
		left: 0;
		top: 0;
		width: max(100%, 26rem);
		height: 9rem;
		margin: 0;
		padding: 0.4rem;
		border: 2px solid var(--accent);
		resize: both;
		white-space: pre-wrap;
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.2);
	}
	tr.spacer td {
		padding: 0;
		border: 0;
		height: auto;
	}
	.empty {
		padding: 2rem;
		text-align: center;
		color: var(--ink-3);
	}
	.mhelp {
		color: var(--ink-2);
		font-size: 0.875rem;
	}
	.fixes {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		max-height: 50vh;
		overflow: auto;
		font-size: 0.8125rem;
	}
	.fixes li {
		border-bottom: 1px solid var(--rule);
		padding: 0.3rem 0;
	}
	.fixes label {
		display: grid;
		grid-template-columns: auto 11rem 1fr;
		gap: 0.2rem 0.5rem;
		align-items: baseline;
	}
	.fixes .why {
		grid-column: 3;
		color: var(--ink-3);
	}
	.fixes .where {
		color: var(--ink-3);
	}
	.fixes del {
		color: var(--imp-error);
	}
	.fixes ins {
		color: var(--imp-valid);
		text-decoration: none;
	}
	.mactions {
		display: flex;
		gap: 0.5rem;
	}
	@media (max-width: 900px) {
		.with-panel .work {
			grid-template-columns: minmax(0, 1fr);
		}
		.work :global(.cleanup) {
			position: static;
			max-height: none;
		}
	}
</style>
