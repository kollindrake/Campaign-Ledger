<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import { renderRich } from '#lib/render-doc';
	import { docFromShorthand } from '#lib/richtext';
	import { DUPLICATE_ACTION_LABEL, type Decision, type DraftRecord, type DuplicateAction } from '#lib/import/records';
	import type { FinalRecord } from '#lib/import/finalize';
	import type { ExistingRecord } from '#lib/import/schema';
	import { MATCH_LABEL } from '#lib/import/validate';
	import { normName } from '#lib/import/values';
	import type { Wizard } from './wizard.svelte';

	// Step 5: decisions the checks can't make. Duplicates (side by side, with
	// field-level merge), directories and references that match nothing, the
	// defaults, and a preview of records as they will appear. Duplicates are
	// skipped until the user chooses otherwise, and nothing is ever updated
	// because of a similar name alone.
	let { w }: { w: Wizard } = $props();

	const a = $derived(w.analysis);
	const ctx = $derived(w.ctx!);
	const n = (x: number) => x.toLocaleString('en');
	const KIND_LABEL: Record<string, string> = { character: 'Character', location: 'Location', faction: 'Organization', article: 'Article', event: 'Event', session: 'Session', calendar: 'Calendar', timeline: 'Timeline' };
	const dirPath = (id: string | null) => (id ? (ctx.directories.find((d) => d.id === id)?.path ?? '') : 'World');

	// ---------- duplicates ----------
	const dupList = $derived(w.records.filter((r) => !r.excluded && w.info(r.rid)?.dup));
	let dupLimit = $state(25);
	let open = $state<string | null>(null);

	function decision(rid: string): Decision {
		return w.decisions[rid] ?? { action: 'skip' };
	}
	function setAction(r: DraftRecord, action: DuplicateAction) {
		const dup = w.info(r.rid)?.dup;
		const prev = decision(r.rid);
		const targetId = prev.targetId ?? dup?.existing[0]?.record.id;
		w.decisions[r.rid] = { ...prev, action, targetId, name: action === 'rename' ? (prev.name ?? `${r.values.name ?? ''} (imported)`) : prev.name };
		if (action === 'merge' || action === 'manual') open = r.rid;
	}
	let bulk = $state<DuplicateAction>('skip');
	let bulkNote = $state('');
	function applyBulk() {
		let skipped = 0;
		for (const r of dupList) {
			const best = w.info(r.rid)?.dup?.existing[0];
			// overwriting needs more than a similar name
			if ((bulk === 'update' || bulk === 'merge') && (!best || best.reason === 'similar')) {
				skipped++;
				continue;
			}
			setAction(r, bulk);
		}
		open = null;
		bulkNote = skipped ? `${skipped} ${skipped === 1 ? 'record matches' : 'records match'} only by a similar name, so ${skipped === 1 ? 'it was' : 'they were'} left as they were. Choose for ${skipped === 1 ? 'it' : 'them'} one by one.` : '';
	}
	const mergeable = (r: DraftRecord) => w.fields.filter((f) => !['name', 'id', 'externalId', 'kind'].includes(f.key) && (r.values[f.key] ?? '').trim());
	function toggleField(rid: string, key: string) {
		const d = decision(rid);
		const set = new Set(d.fields ?? []);
		if (set.has(key)) set.delete(key);
		else set.add(key);
		w.decisions[rid] = { ...d, fields: [...set] };
	}
	function existingValue(e: ExistingRecord, key: string): string {
		switch (key) {
			case 'summary':
				return e.summary;
			case 'tags':
				return e.tags.join(', ');
			case 'visibility':
				return e.visibility === 'gm' ? 'GM' : 'Players';
			case 'directory':
				return dirPath(e.directoryId);
			case 'kind':
				return KIND_LABEL[e.kind] ?? e.kind;
			case 'externalId':
				return e.externalId ?? '';
			case 'name':
				return e.name;
			default:
				return '…';
		}
	}
	const rowOf = (rid: string) => w.records.find((r) => r.rid === rid)?.row ?? 0;

	// ---------- directories ----------
	const dirFixes = $derived(Object.entries(w.options.directoryFixes));
	function setDir(key: string, value: string) {
		if (!value) delete w.options.directoryFixes[key];
		else if (value === 'create') w.options.directoryFixes[key] = { action: 'create' };
		else if (value === 'remove') w.options.directoryFixes[key] = { action: 'remove' };
		else w.options.directoryFixes[key] = { action: 'match', id: value };
	}
	const liveDirs = $derived(ctx.directories.filter((d) => !d.archived).sort((x, y) => x.path.localeCompare(y.path)));

	// ---------- references ----------
	let refLimit = $state(25);
	let refSearch = $state<Record<string, string>>({});
	function setRef(key: string, value: string) {
		if (!value) delete w.options.referenceFixes[key];
		else if (value === 'create' || value === 'remove' || value === 'later') w.options.referenceFixes[key] = { action: value };
		else w.options.referenceFixes[key] = { action: 'match', id: value };
	}
	function refValue(key: string) {
		const f = w.options.referenceFixes[key];
		return !f ? '' : f.action === 'match' ? f.id : f.action;
	}
	function searchExisting(q: string) {
		const s = normName(q);
		if (s.length < 2) return [];
		return ctx.existing.filter((e) => normName(e.name).includes(s)).slice(0, 8);
	}
	const missingRefs = $derived(a?.refs.filter((r) => r.state === 'missing').length ?? 0);
	function bulkRefs(action: 'create' | 'remove' | 'later') {
		for (const r of a?.refs ?? []) if (r.state === 'missing') w.options.referenceFixes[r.key] = { action };
	}

	// ---------- preview ----------
	const ready = $derived(a ? w.records.filter((r) => { const x = w.info(r.rid); return x && (x.action === 'create' || x.action === 'update' || x.action === 'merge'); }) : []);
	let previewAt = $state(0);
	let preview = $state.raw<FinalRecord | null>(null);
	$effect(() => {
		const r = ready[Math.min(previewAt, ready.length - 1)];
		void JSON.stringify(w.options);
		void JSON.stringify(w.decisions);
		if (!r || !w.worker) {
			preview = null;
			return;
		}
		let live = true;
		void w.worker.preview(w.destKey, $state.snapshot(w.options), w.records, $state.snapshot(w.decisions), r.rid).then((p) => {
			if (live) preview = p && 'name' in p ? (p as FinalRecord) : null;
		});
		return () => {
			live = false;
		};
	});
	const body = $derived(preview ? renderRich(docFromShorthand(preview.body, () => false), { resolve: () => null, asset: (f) => `/c/${w.slug}/theme-assets/${f}`, gm: true }) : []);
	const previewDir = $derived.by(() => {
		const d = preview?.directory;
		if (!d) return '';
		return d.status === 'existing' || d.status === 'create' ? `World / ${d.path}` : d.status === 'none' ? 'World' : '';
	});
	const refName = (x: FinalRecord['parent']) => (!x ? '' : 'name' in x ? x.name : '');
</script>

<div class="review">
	{#if !a}
		<p class="muted">Checking the records…</p>
	{:else}
		<section class="summary" aria-label="Summary">
			<div><span class="num create">{n(a.counts.create)}</span> new</div>
			<div><span class="num">{n(a.counts.update + a.counts.merge)}</span> updated</div>
			<div><span class="num">{n(a.counts.skip)}</span> skipped</div>
			<div><span class="num err">{n(a.counts.errors)}</span> with errors</div>
			<div><span class="num">{n(a.counts.excluded)}</span> excluded</div>
			<div><span class="num">{n(a.planned.length)}</span> new directories</div>
			<div><span class="num">{n(a.relations)}</span> relationships</div>
		</section>

		<section>
			<h2>Defaults</h2>
			<div class="opts">
				<fieldset>
					<legend>Visibility when a record doesn’t say</legend>
					<label><input type="radio" bind:group={w.options.visibility} value="gm" /> GM only (recommended)</label>
					<label><input type="radio" bind:group={w.options.visibility} value="members" /> Players can see</label>
				</fieldset>
				<fieldset>
					<legend>Dates like 03/04/2024</legend>
					<label><input type="radio" bind:group={w.options.dayFirst} value={false} /> Month first (April 3 is 04/03)</label>
					<label><input type="radio" bind:group={w.options.dayFirst} value={true} /> Day first (3 April is 03/04)</label>
				</fieldset>
				<fieldset>
					<legend>Scope when a record doesn’t say</legend>
					<label><input type="radio" bind:group={w.options.scope} value={null} /> By kind (campaign records stay in this campaign)</label>
					<label><input type="radio" bind:group={w.options.scope} value="world" /> World</label>
					<label><input type="radio" bind:group={w.options.scope} value="campaign" /> This campaign only</label>
				</fieldset>
			</div>
		</section>

		<section>
			<header class="sh">
				<h2>Potential duplicates <span class="count">{n(dupList.length)}</span></h2>
				{#if dupList.length}
					<span class="bulk">
						<select bind:value={bulk} aria-label="Action for every duplicate">
							{#each Object.entries(DUPLICATE_ACTION_LABEL) as [k, label] (k)}{#if k !== 'manual'}<option value={k}>{label}</option>{/if}{/each}
						</select>
						<button type="button" class="btn small" onclick={applyBulk}>Apply to all</button>
					</span>
				{/if}
			</header>
			{#if bulkNote}<p class="note">{bulkNote}</p>{/if}
			{#if !dupList.length}
				<p class="muted">No record matches one that already exists or another in the file.</p>
			{:else}
				<p class="muted">Duplicates are skipped unless you choose otherwise. Updating replaces the existing record’s fields with the imported ones; you will be asked to confirm before anything is overwritten.</p>
				<ul class="dups">
					{#each dupList.slice(0, dupLimit) as r (r.rid)}
						{@const dup = w.info(r.rid)!.dup!}
						{@const d = decision(r.rid)}
						{@const target = dup.existing.find((x) => x.record.id === d.targetId) ?? dup.existing[0]}
						<li class:open={open === r.rid}>
							<div class="dline">
								<button type="button" class="btn small ghost" onclick={() => (open = open === r.rid ? null : r.rid)} aria-expanded={open === r.rid} aria-label="Compare">
									<Icon name={open === r.rid ? 'chevron-down' : 'chevron-right'} size="sm" />
								</button>
								<span class="who">
									<strong>{r.values.name || '(no name)'}</strong>
									<span class="muted">row {r.row || 'new'}</span>
								</span>
								<span class="match">
									{#if target}
										{MATCH_LABEL[target.reason]}: <strong>{target.record.name}</strong> <span class="muted">({KIND_LABEL[target.record.kind]}, {dirPath(target.record.directoryId)})</span>
									{:else if dup.inFile}
										Same as row {rowOf(dup.inFile)} in this file
									{/if}
								</span>
								<select value={d.action} onchange={(e) => setAction(r, e.currentTarget.value as DuplicateAction)} aria-label="What to do with {r.values.name}">
									{#each Object.entries(DUPLICATE_ACTION_LABEL) as [k, label] (k)}
										{#if !((k === 'update' || k === 'merge') && !dup.existing.length)}<option value={k}>{label}</option>{/if}
									{/each}
								</select>
							</div>
							{#if d.action === 'rename'}
								<label class="rename">New name <input type="text" value={d.name ?? ''} oninput={(e) => (w.decisions[r.rid] = { ...d, name: e.currentTarget.value })} /></label>
							{/if}
							{#if open === r.rid}
								<div class="compare">
									{#if dup.existing.length > 1}
										<label class="target">
											Existing record
											<select value={target?.record.id} onchange={(e) => (w.decisions[r.rid] = { ...d, targetId: e.currentTarget.value })}>
												{#each dup.existing as x (x.record.id)}<option value={x.record.id}>{x.record.name} · {MATCH_LABEL[x.reason]}{x.reason === 'similar' ? ` (${Math.round(x.score * 100)}%)` : ''}</option>{/each}
											</select>
										</label>
									{/if}
									<table>
										<thead>
											<tr>
												{#if d.action === 'merge'}<th class="pick">Take</th>{/if}
												<th>Field</th>
												<th>Imported</th>
												<th>Existing{target ? ` (updated ${new Date(target.record.updatedAt).toLocaleDateString()})` : ''}</th>
											</tr>
										</thead>
										<tbody>
											{#each [w.fields.find((f) => f.key === 'name')!, ...mergeable(r)].filter(Boolean) as f (f.key)}
												{@const mine = r.values[f.key] ?? ''}
												{@const theirs = target ? existingValue(target.record, f.key) : ''}
												<tr class:diff={theirs !== '…' && mine.trim() !== theirs.trim()}>
													{#if d.action === 'merge'}
														<td class="pick">{#if f.key !== 'name'}<input type="checkbox" checked={d.fields?.includes(f.key) ?? false} onchange={() => toggleField(r.rid, f.key)} aria-label="Take {f.label} from the import" />{/if}</td>
													{/if}
													<th>{f.label}</th>
													<td>{mine.length > 240 ? `${mine.slice(0, 240)}…` : mine}</td>
													<td class="muted">{theirs === '…' ? 'not compared' : theirs}</td>
												</tr>
											{/each}
										</tbody>
									</table>
									{#if d.action === 'merge'}<p class="muted">Only the ticked fields replace the existing values ({d.fields?.length ?? 0} ticked).</p>{/if}
									{#if d.action === 'manual'}<p class="muted">This record stays out of the import until you pick another action, or edit it in Refine Data.</p>{/if}
								</div>
							{/if}
						</li>
					{/each}
				</ul>
				{#if dupList.length > dupLimit}<button type="button" class="btn small" onclick={() => (dupLimit += 50)}>Show more ({n(dupList.length - dupLimit)} left)</button>{/if}
			{/if}
		</section>

		{#if a.directories.length || dirFixes.length}
			<section>
				<h2>Directories <span class="count">{n(a.directories.length)}</span></h2>
				<table class="list">
					<thead><tr><th>Directory in the file</th><th>Records</th><th>Status</th><th>Resolution</th></tr></thead>
					<tbody>
						{#each a.directories as d (d.key)}
							{@const fix = w.options.directoryFixes[d.key]}
							<tr>
								<td>{d.path}</td>
								<td>{n(d.count)}</td>
								<td class:warn={d.reason === 'Will be created'} class:err={d.reason !== 'Will be created'}>{d.reason}</td>
								<td>
									<select value={fix ? (fix.action === 'match' ? fix.id : fix.action) : ''} onchange={(e) => setDir(d.key, e.currentTarget.value)} aria-label="Resolve {d.path}">
										<option value="">{d.reason === 'Will be created' ? 'Create it' : 'Unresolved'}</option>
										{#if ctx.canCreateDirectories && d.reason !== 'Will be created'}<option value="create">Create it</option>{/if}
										<option value="remove">Leave the records without a directory</option>
										<optgroup label="Use an existing directory">
											{#if d.suggestion}<option value={d.suggestion.id}>{d.suggestion.path} (suggested)</option>{/if}
											{#each liveDirs as x (x.id)}<option value={x.id}>{x.path}</option>{/each}
										</optgroup>
									</select>
								</td>
							</tr>
						{/each}
						{#each dirFixes.filter(([k]) => !a.directories.some((d) => d.key === k)) as [k, fix] (k)}
							<tr>
								<td>{k.replaceAll('/', ' / ')}</td>
								<td></td>
								<td class="ok">{fix.action === 'match' ? `Uses ${dirPath(fix.id)}` : fix.action === 'remove' ? 'No directory' : 'Created'}</td>
								<td><button type="button" class="btn small ghost" onclick={() => setDir(k, '')}><Icon name="rotate-ccw" size="sm" /> Undo</button></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}

		{#if a.refs.length}
			<section>
				<header class="sh">
					<h2>References <span class="count">{n(missingRefs)} unresolved</span></h2>
					{#if missingRefs}
						<span class="bulk">
							<button type="button" class="btn small" onclick={() => bulkRefs('create')}>Create missing entries</button>
							<button type="button" class="btn small" onclick={() => bulkRefs('later')}>Resolve all later</button>
							<button type="button" class="btn small ghost" onclick={() => bulkRefs('remove')}>Remove all</button>
						</span>
					{/if}
				</header>
				<p class="muted">Links to records in this file are made after they are created. A reference left for later stays in the text as [[Name]] and links once that entry exists.</p>
				<table class="list">
					<thead><tr><th>Reference</th><th>Field</th><th>Uses</th><th>Resolution</th></tr></thead>
					<tbody>
						{#each a.refs.slice(0, refLimit) as ref (ref.key)}
							<tr>
								<td>{ref.text}</td>
								<td>{ref.fieldLabel}</td>
								<td>{n(ref.count)}</td>
								<td class="res">
									<select value={refValue(ref.key)} onchange={(e) => setRef(ref.key, e.currentTarget.value)} aria-label="Resolve {ref.text}">
										<option value="">Unresolved</option>
										{#each ref.suggestions as s (s.id)}<option value={s.id}>Link to {s.name} ({KIND_LABEL[s.kind] ?? s.kind})</option>{/each}
										{#if ref.state === 'matched' && !ref.suggestions.some((s) => s.id === refValue(ref.key))}<option value={refValue(ref.key)}>Link to {ref.matchedName}</option>{/if}
										<option value="create">Create a new entry “{ref.text}”</option>
										<option value="remove">Remove the reference</option>
										<option value="later">Resolve later</option>
									</select>
									<input
										type="search"
										placeholder="Find an entry"
										aria-label="Find an entry for {ref.text}"
										value={refSearch[ref.key] ?? ''}
										oninput={(e) => (refSearch[ref.key] = e.currentTarget.value)}
									/>
									{#if (refSearch[ref.key] ?? '').length > 1}
										<ul class="found">
											{#each searchExisting(refSearch[ref.key]) as e (e.id)}
												<li><button type="button" class="link" onclick={() => (setRef(ref.key, e.id), (refSearch[ref.key] = ''))}>{e.name} <span class="muted">{KIND_LABEL[e.kind]}</span></button></li>
											{:else}
												<li class="muted">No entry matches.</li>
											{/each}
										</ul>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
				{#if a.refs.length > refLimit}<button type="button" class="btn small" onclick={() => (refLimit += 50)}>Show more ({n(a.refs.length - refLimit)} left)</button>{/if}
			</section>
		{/if}

		<section>
			<header class="sh">
				<h2>Preview</h2>
				{#if ready.length}
					<span class="bulk">
						<button type="button" class="btn small ghost" onclick={() => (previewAt = Math.max(0, previewAt - 1))} disabled={previewAt === 0} aria-label="Previous record"><Icon name="chevron-left" size="sm" /></button>
						<select bind:value={previewAt} aria-label="Record to preview">
							{#each ready.slice(0, 500) as r, i (r.rid)}<option value={i}>{r.values.name || '(no name)'}</option>{/each}
						</select>
						<button type="button" class="btn small ghost" onclick={() => (previewAt = Math.min(ready.length - 1, previewAt + 1))} disabled={previewAt >= ready.length - 1} aria-label="Next record"><Icon name="chevron-right" size="sm" /></button>
					</span>
				{/if}
			</header>
			{#if !ready.length}
				<p class="muted">No record is ready to import yet.</p>
			{:else if preview}
				<article class="card">
					<p class="kicker">
						{KIND_LABEL[preview.kind]}{previewDir ? ` · ${previewDir}` : ''}
						· {preview.visibility === 'gm' ? 'GM only' : 'Players can see'}
						{#if preview.action !== 'create'}<span class="chip">{preview.action === 'update' ? 'Updates an existing record' : `Merges ${preview.fields.length} fields`}</span>{/if}
					</p>
					<h3>{preview.name}</h3>
					{#if preview.character}<p class="sub">{[preview.character.title, preview.character.role === 'pc' ? 'Player character' : preview.character.role === 'ally' ? 'Ally' : 'NPC', refName(preview.character.affiliation)].filter(Boolean).join(' · ')}</p>{/if}
					{#if preview.session}<p class="sub">Session {preview.session.number}{preview.session.playedOn ? ` · ${preview.session.playedOn}` : ''}</p>{/if}
					{#if preview.parent}<p class="sub">Part of {refName(preview.parent) || '—'}</p>{/if}
					{#if preview.image}<img src="/c/{w.slug}/theme-assets/{preview.image}" alt="" class="img" />{/if}
					{#if preview.summary}<p class="lede">{preview.summary}</p>{/if}
					{#if body.length}<div class="rt"><RichText body={body} headingOffset={2} /></div>{/if}
					{#if Object.keys(preview.props).length}
						<dl class="props">
							{#each Object.entries(preview.props) as [k, v] (k)}<dt>{w.fields.find((f) => f.key === k)?.label ?? k}</dt><dd>{v}</dd>{/each}
						</dl>
					{/if}
					{#if preview.relations.length}<p class="sub">Relationships: {preview.relations.map((x) => `${x.label}: ${refName(x.ref) || 'removed'}`).join('; ')}</p>{/if}
					{#if preview.tags.length}<p class="tags">{#each preview.tags as t (t)}<span class="chip">{t}</span>{/each}</p>{/if}
					{#if preview.gmNotes}<p class="gm"><strong>GM notes:</strong> {preview.gmNotes}</p>{/if}
				</article>
			{/if}
		</section>
	{/if}
</div>

<style>
	.review {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		font-size: 0.875rem;
	}
	h2 {
		font-size: 1rem;
		margin-bottom: 0.4rem;
	}
	.count {
		font-weight: 400;
		color: var(--ink-3);
		font-size: 0.8125rem;
		margin-left: 0.3rem;
	}
	.muted {
		color: var(--ink-3);
	}
	.note {
		color: var(--imp-warn);
	}
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.5rem;
		padding: 0.6rem 0.8rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 6px);
		background: var(--surface);
		color: var(--ink-2);
	}
	.num {
		font-weight: 700;
		font-size: 1.1rem;
		color: var(--ink);
		margin-right: 0.2rem;
		font-variant-numeric: tabular-nums;
	}
	.num.create {
		color: var(--imp-valid);
	}
	.num.err {
		color: var(--imp-error);
	}
	.opts {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem 2rem;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	legend {
		font-weight: 600;
		margin-bottom: 0.2rem;
	}
	.sh {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.bulk {
		display: inline-flex;
		gap: 0.35rem;
		align-items: center;
		margin-left: auto;
	}
	.dups {
		list-style: none;
		margin: 0.4rem 0;
		padding: 0;
		border-top: 1px solid var(--rule);
	}
	.dups li {
		border-bottom: 1px solid var(--rule);
		padding: 0.35rem 0;
	}
	.dline {
		display: grid;
		grid-template-columns: auto minmax(9rem, 1fr) minmax(0, 2fr) auto;
		gap: 0.5rem;
		align-items: center;
	}
	.who {
		display: flex;
		flex-direction: column;
	}
	.rename,
	.target {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin: 0.35rem 0 0 2.5rem;
	}
	.compare {
		margin: 0.4rem 0 0.4rem 2.5rem;
	}
	.compare table,
	.list {
		width: 100%;
		border-collapse: collapse;
	}
	.compare th,
	.compare td,
	.list th,
	.list td {
		text-align: left;
		padding: 0.3rem 0.5rem;
		border-bottom: 1px solid var(--rule);
		vertical-align: top;
		word-break: break-word;
	}
	.compare thead th,
	.list thead th {
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	.compare tbody th {
		width: 9rem;
		font-weight: 600;
	}
	.compare tr.diff td:nth-last-child(2) {
		background: color-mix(in srgb, var(--accent) 8%, transparent);
	}
	.pick {
		width: 3rem;
		text-align: center;
	}
	.warn {
		color: var(--imp-warn);
	}
	.err {
		color: var(--imp-error);
	}
	.ok {
		color: var(--imp-valid);
	}
	.res {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		position: relative;
	}
	.res input {
		width: 10rem;
	}
	.found {
		list-style: none;
		margin: 0;
		padding: 0.25rem;
		width: 100%;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 6px);
		background: var(--surface);
	}
	.link {
		border: 0;
		background: none;
		padding: 0.1rem 0;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
		text-align: left;
	}
	.card {
		max-width: 46rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 6px);
		background: var(--surface);
	}
	.card h3 {
		font-size: 1.5rem;
		margin: 0.15rem 0 0.3rem;
	}
	.sub {
		color: var(--ink-2);
	}
	.lede {
		font-size: 1rem;
		margin: 0.5rem 0;
	}
	.img {
		max-width: 12rem;
		max-height: 12rem;
		float: right;
		margin: 0 0 0.5rem 1rem;
		border-radius: var(--radius-sm, 6px);
	}
	.props {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.2rem 1rem;
	}
	.props dt {
		color: var(--ink-3);
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.gm {
		margin-top: 0.5rem;
		padding: 0.4rem 0.6rem;
		border-left: 3px solid var(--accent);
		background: var(--surface-2);
	}
	@media (max-width: 760px) {
		.dline {
			grid-template-columns: auto 1fr;
		}
		.dline .match,
		.dline select {
			grid-column: 2;
		}
	}
</style>
