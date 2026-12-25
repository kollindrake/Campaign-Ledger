import type { EntryKind } from '#lib/types';
import type { DirectoryRef, ExistingRecord, ImportContext, ImportDestination, ImportField } from './schema';
import { KIND_VALUES } from './schema';
import type { Decision, DraftRecord, ImportOptions } from './records';
import {
	directorySegments,
	isIsoDate,
	looksLikeFormula,
	looksLikeHtml,
	NameIndex,
	normName,
	parseBoolean,
	parseNumber,
	parseRelations,
	parseVisibility,
	parseWorldDate,
	splitRefs,
	splitTags,
	standardDate,
	standardNumber,
	uniqueTags,
	SIMILAR
} from './values';
import { validateDate } from '#lib/calendar';
import { readIdentifier } from '#lib/identifier';
import { resolveTitleLinks, titleIndex, type LinkTarget } from '#lib/wikilinks';

// Checks for imported records, shared by the wizard and the server. The
// Checker indexes the campaign (directories, existing records, calendars)
// and the records being imported once, then answers per record: its issues,
// its possible duplicates, and where its directory and references resolve.
// ERROR blocks a record, WARNING lets it through, DUPLICATE waits for a
// decision (skipped by default), VALID is ready.

export type IssueLevel = 'error' | 'warning';

export interface Issue {
	/** null = the whole record */
	field: string | null;
	level: IssueLevel;
	code: string;
	message: string;
	/** a safe, deterministic correction */
	fix?: { value: string; label: string };
}

export type MatchReason = 'id' | 'source' | 'identifier' | 'exact' | 'directory' | 'normalized' | 'similar';

export const MATCH_LABEL: Record<MatchReason, string> = {
	id: 'Same record ID',
	source: 'Same source ID',
	identifier: 'Same unique identifier',
	exact: 'Same name',
	directory: 'Same name in the same directory',
	normalized: 'Same name, ignoring case and punctuation',
	similar: 'Similar name'
};

export interface DuplicateInfo {
	existing: { record: ExistingRecord; reason: MatchReason; score: number }[];
	/** an earlier record in this file with the same source ID or name */
	inFile: string | null;
}

export type RecordStatus = 'valid' | 'warning' | 'error' | 'duplicate' | 'excluded';

export type DirResolution =
	| { status: 'none' }
	| { status: 'existing'; id: string; path: string }
	| { status: 'create'; key: string; parentId: string | null; segments: string[]; missing: string[]; path: string }
	| { status: 'removed' }
	| { status: 'archived'; id: string; path: string }
	| { status: 'blocked'; key: string; path: string; reason: string; suggestion: DirectoryRef | null };

export type RefResolution =
	| { status: 'existing'; id: string; name: string }
	| { status: 'import'; rid: string; name: string }
	| { status: 'create'; name: string }
	| { status: 'removed' }
	| { status: 'later'; name: string }
	| { status: 'missing'; name: string; suggestions: ExistingRecord[] };

export const dirKey = (segments: string[]) => segments.map(normName).join('/');

export class Checker {
	readonly fields: Map<string, ImportField>;
	private dirsByParent = new Map<string | null, DirectoryRef[]>();
	private dirById: Map<string, DirectoryRef>;
	private existingById: Map<string, ExistingRecord>;
	private existingBySource = new Map<string, ExistingRecord>();
	private existingByIdent = new Map<string, ExistingRecord>();
	private byIdent = new Map<string, DraftRecord>();
	private links: ReturnType<typeof titleIndex> | null = null;
	private existingByNorm = new Map<string, ExistingRecord[]>();
	private existingNames = new NameIndex<ExistingRecord>();
	private calendars: Map<string, ImportContext['calendars'][number]>;
	private calendarsByNorm = new Map<string, ImportContext['calendars'][number]>();
	private players = new Map<string, ImportContext['players'][number]>();
	private images: Set<string>;
	private relTypes = new Map<string, ImportContext['relationTypes'][number]>();
	// the records being imported
	private records: DraftRecord[] = [];
	private bySource = new Map<string, DraftRecord>();
	private byNorm = new Map<string, DraftRecord>();
	private dirPlan = new Map<string, DirResolution>();
	private similarCache = new Map<string, { item: ExistingRecord; score: number }[]>();

	constructor(
		readonly ctx: ImportContext,
		readonly dest: ImportDestination,
		readonly options: ImportOptions
	) {
		this.fields = new Map(dest.fields.map((f) => [f.key, f]));
		this.dirById = new Map(ctx.directories.map((d) => [d.id, d]));
		for (const d of ctx.directories) {
			const list = this.dirsByParent.get(d.parentId);
			if (list) list.push(d);
			else this.dirsByParent.set(d.parentId, [d]);
		}
		this.existingById = new Map(ctx.existing.map((e) => [e.id, e]));
		for (const e of ctx.existing) {
			if (e.externalId) this.existingBySource.set(e.externalId.toLocaleLowerCase(), e);
			if (e.identifier) this.existingByIdent.set(e.identifier, e);
			const n = normName(e.name);
			const list = this.existingByNorm.get(n);
			if (list) list.push(e);
			else this.existingByNorm.set(n, [e]);
			this.existingNames.add(n, e);
		}
		this.calendars = new Map(ctx.calendars.map((c) => [c.id, c]));
		for (const c of ctx.calendars) this.calendarsByNorm.set(normName(c.name), c);
		for (const p of ctx.players) {
			this.players.set(p.handle.toLocaleLowerCase(), p);
			this.players.set(normName(p.name), p);
		}
		this.images = new Set(ctx.images.map((i) => i.toLocaleLowerCase()));
		for (const t of ctx.relationTypes) {
			this.relTypes.set(normName(t.name), t);
			if (t.inverseName) this.relTypes.set(normName(t.inverseName), t);
		}
	}

	/** Index the records (call again after rows are added, removed, excluded or renamed). */
	setRecords(records: DraftRecord[]) {
		this.records = records;
		this.bySource.clear();
		this.byNorm.clear();
		this.byIdent.clear();
		this.links = null;
		for (const r of records) {
			if (r.excluded) continue;
			const src = r.values.externalId?.trim().toLocaleLowerCase();
			if (src && !this.bySource.has(src)) this.bySource.set(src, r);
			const ident = this.identifierOf(r);
			if (ident && !this.byIdent.has(ident)) this.byIdent.set(ident, r);
			const n = this.normKey(r);
			if (n && !this.byNorm.has(n)) this.byNorm.set(n, r);
		}
		this.planDirectories();
	}

	/** The identifier a record asks for, tidied (null: none, or one that can't be used). */
	identifierOf(r: DraftRecord): string | null {
		const raw = r.values.identifier?.trim();
		if (!raw) return null;
		const s = readIdentifier(raw);
		return typeof s === 'string' ? s : null;
	}

	/** Every entry a ((Name)) link in this import may reach: existing entries and the records in the file. */
	private linkIndex() {
		if (this.links) return this.links;
		const targets: LinkTarget[] = this.ctx.existing.map((e) => ({ id: e.id, name: e.name, slug: e.identifier, path: e.directoryId ? (this.dirById.get(e.directoryId)?.path ?? '') : '' }));
		for (const r of this.records) {
			if (r.excluded || !r.values.name?.trim()) continue;
			targets.push({
				id: `row:${r.rid}`,
				name: r.values.name.trim(),
				slug: this.identifierOf(r) ?? undefined,
				path: this.pathOf(r)
					.filter((s) => normName(s) !== 'world')
					.join(' / ')
			});
		}
		this.links = titleIndex(targets);
		return this.links;
	}

	private normKey(r: DraftRecord) {
		const n = normName(r.values.name ?? '');
		return n ? `${this.kindOf(r) ?? ''}:${n}` : '';
	}

	/** The kind of entry a record becomes. */
	kindOf(r: DraftRecord): EntryKind | null {
		if (this.dest.kind) return this.dest.kind;
		return KIND_VALUES[(r.values.kind ?? '').trim().toLocaleLowerCase()] ?? null;
	}

	// ---------- directories ----------

	/** The directory path a record asks for (Directory, or Parent Directory + Child Directory). */
	pathOf(r: DraftRecord): string[] {
		const full = r.values.directory?.trim();
		if (full) return directorySegments(full);
		return [...directorySegments(r.values.parentDirectory ?? ''), ...directorySegments(r.values.childDirectory ?? '')];
	}

	private childNamed(parentId: string | null, name: string): DirectoryRef | null {
		const n = normName(name);
		const list = (this.dirsByParent.get(parentId) ?? []).filter((d) => normName(d.name) === n);
		return list.find((d) => !d.archived) ?? list[0] ?? null;
	}

	private walk(segments: string[]): { found: DirectoryRef | null; depth: number } {
		let parent: DirectoryRef | null = null;
		let depth = 0;
		for (const s of segments) {
			const next = this.childNamed(parent?.id ?? null, s);
			if (!next) break;
			parent = next;
			depth++;
		}
		return { found: parent, depth };
	}

	private suggestDirectory(segments: string[]): DirectoryRef | null {
		const want = normName(segments[segments.length - 1] ?? '');
		let best: DirectoryRef | null = null;
		let score = 0;
		for (const d of this.ctx.directories) {
			if (d.archived) continue;
			const s = Math.max(
				normName(d.name) === want ? 1 : 0,
				// "Locations/Cities" vs a directory path
				normName(d.path) === normName(segments.join(' ')) ? 1 : 0
			);
			if (s > score) ((score = s), (best = d));
		}
		if (best) return best;
		const idx = new NameIndex<DirectoryRef>();
		for (const d of this.ctx.directories) if (!d.archived) idx.add(normName(d.name), d);
		return idx.similar(want, 0.5, 1)[0]?.item ?? null;
	}

	private planDirectories() {
		this.dirPlan.clear();
		const newChildren = new Map<string, Set<string>>();
		const { dirChildMax, dirDepthMax } = this.ctx.limits;
		const keys = new Map<string, string[]>();
		for (const r of this.records) {
			if (r.excluded) continue;
			const segs = this.pathOf(r);
			if (segs.length) keys.set(dirKey(segs), segs);
		}
		for (const [key, segs] of keys) {
			const path = segs.join(' / ');
			const fix = this.options.directoryFixes[key];
			if (fix?.action === 'match' && this.dirById.has(fix.id)) {
				const d = this.dirById.get(fix.id)!;
				this.dirPlan.set(key, d.archived ? { status: 'archived', id: d.id, path: d.path } : { status: 'existing', id: d.id, path: d.path });
				continue;
			}
			if (fix?.action === 'remove') {
				this.dirPlan.set(key, { status: 'removed' });
				continue;
			}
			const { found, depth } = this.walk(segs);
			if (depth === segs.length && found) {
				this.dirPlan.set(key, found.archived ? { status: 'archived', id: found.id, path: found.path } : { status: 'existing', id: found.id, path: found.path });
				continue;
			}
			const missing = segs.slice(depth);
			const suggestion = this.suggestDirectory(segs);
			if (!this.ctx.canCreateDirectories || (!this.options.createDirectories && fix?.action !== 'create')) {
				this.dirPlan.set(key, {
					status: 'blocked',
					key,
					path,
					reason: this.ctx.canCreateDirectories ? `No directory “${path}”. Turn on creating directories, match an existing one, or remove it.` : `No directory “${path}”, and your role can't create directories.`,
					suggestion
				});
				continue;
			}
			if (found?.archived) {
				this.dirPlan.set(key, { status: 'blocked', key, path, reason: `“${found.path}” is archived. Restore it in Directory Manager first.`, suggestion });
				continue;
			}
			const baseDepth = found ? found.depth + 1 : 0;
			if (baseDepth + missing.length > dirDepthMax) {
				this.dirPlan.set(key, { status: 'blocked', key, path, reason: `Directories nest up to ${dirDepthMax} levels deep.`, suggestion });
				continue;
			}
			// count new directories per level across the whole import
			let parentKey = found ? `id:${found.id}` : 'root';
			let blocked: string | null = null;
			for (let i = 0; i < missing.length; i++) {
				const set = newChildren.get(parentKey) ?? new Set<string>();
				set.add(normName(missing[i]));
				newChildren.set(parentKey, set);
				const existing = i === 0 ? (this.dirsByParent.get(found?.id ?? null) ?? []).filter((d) => !d.archived).length : 0;
				if (existing + set.size > dirChildMax) {
					blocked = `“${i === 0 ? (found?.path ?? 'World') : missing.slice(0, i).join(' / ')}” would have more than ${dirChildMax} directories (the Directory Manager limit).`;
					break;
				}
				parentKey = `${parentKey}/${normName(missing[i])}`;
			}
			if (blocked) {
				this.dirPlan.set(key, { status: 'blocked', key, path, reason: blocked, suggestion });
				continue;
			}
			this.dirPlan.set(key, { status: 'create', key, parentId: found?.id ?? null, segments: segs, missing, path });
		}
	}

	directoryOf(r: DraftRecord): DirResolution {
		const segs = this.pathOf(r);
		if (!segs.length) return { status: 'none' };
		return this.dirPlan.get(dirKey(segs)) ?? { status: 'none' };
	}

	/** Directories this import would create, parents first. */
	plannedDirectories(): { key: string; path: string; parentId: string | null; missing: string[] }[] {
		const out = new Map<string, { key: string; path: string; parentId: string | null; missing: string[] }>();
		for (const r of this.records) {
			if (r.excluded) continue;
			const d = this.directoryOf(r);
			if (d.status === 'create') out.set(d.key, { key: d.key, path: d.path, parentId: d.parentId, missing: d.missing });
		}
		return [...out.values()];
	}

	/** Every distinct directory that resolves to nothing usable, with the records that use it. */
	unresolvedDirectories(): { key: string; path: string; reason: string; suggestion: DirectoryRef | null; count: number }[] {
		const out = new Map<string, { key: string; path: string; reason: string; suggestion: DirectoryRef | null; count: number }>();
		for (const r of this.records) {
			if (r.excluded) continue;
			const d = this.directoryOf(r);
			if (d.status === 'blocked') {
				const o = out.get(d.key) ?? { key: d.key, path: d.path, reason: d.reason, suggestion: d.suggestion, count: 0 };
				o.count++;
				out.set(d.key, o);
			} else if (d.status === 'create') {
				const o = out.get(d.key) ?? { key: d.key, path: d.path, reason: 'Will be created', suggestion: this.suggestDirectory(d.segments), count: 0 };
				o.count++;
				out.set(d.key, o);
			}
		}
		return [...out.values()];
	}

	// ---------- references ----------

	resolveRef(text: string, kinds: EntryKind[] = [], self?: DraftRecord): RefResolution {
		const name = text.trim().replace(/^\[\[(.+?)(\|.*)?\]\]$/, '$1');
		const n = normName(name);
		const fix = this.options.referenceFixes[n];
		if (fix?.action === 'match' && this.existingById.has(fix.id)) return { status: 'existing', id: fix.id, name: this.existingById.get(fix.id)!.name };
		if (fix?.action === 'remove') return { status: 'removed' };
		if (fix?.action === 'later') return { status: 'later', name };
		const kindOk = (k: EntryKind | null) => !kinds.length || (k !== null && kinds.includes(k));
		const byId = this.existingById.get(name);
		if (byId && kindOk(byId.kind)) return { status: 'existing', id: byId.id, name: byId.name };
		const src = this.bySource.get(name.toLocaleLowerCase());
		if (src && src !== self && kindOk(this.kindOf(src))) return { status: 'import', rid: src.rid, name: src.values.name ?? name };
		const exSrc = this.existingBySource.get(name.toLocaleLowerCase());
		if (exSrc && kindOk(exSrc.kind)) return { status: 'existing', id: exSrc.id, name: exSrc.name };
		// a record in this file with that name (of an allowed kind)
		for (const k of kinds.length ? kinds : [this.dest.kind ?? '']) {
			const r = this.byNorm.get(`${k}:${n}`);
			if (r && r !== self) return { status: 'import', rid: r.rid, name: r.values.name ?? name };
		}
		if (!kinds.length) for (const r of this.records) if (!r.excluded && r !== self && normName(r.values.name ?? '') === n) return { status: 'import', rid: r.rid, name: r.values.name ?? name };
		const named = (this.existingByNorm.get(n) ?? []).filter((e) => kindOk(e.kind));
		if (named.length) return { status: 'existing', id: named[0].id, name: named[0].name };
		if (fix?.action === 'create') return { status: 'create', name };
		const suggestions = this.existingNames
			.similar(n, 0.5, 8)
			.map((s) => s.item)
			.filter((e) => kindOk(e.kind))
			.slice(0, 3);
		return { status: 'missing', name, suggestions };
	}

	/** References in a record: field key -> the names it points at. */
	refsOf(r: DraftRecord): { field: ImportField; text: string; type: string | null }[] {
		const out: { field: ImportField; text: string; type: string | null }[] = [];
		for (const f of this.dest.fields) {
			const v = r.values[f.key]?.trim();
			if (!v) continue;
			if (f.type === 'reference') out.push({ field: f, text: v, type: null });
			else if (f.type === 'references') {
				if (f.key === 'related') for (const x of parseRelations(v)) out.push({ field: f, text: x.target, type: x.type });
				else for (const x of splitRefs(v)) out.push({ field: f, text: x, type: null });
			}
		}
		return out;
	}

	relationType(name: string | null) {
		return name ? (this.relTypes.get(normName(name)) ?? null) : null;
	}

	// ---------- duplicates ----------

	duplicates(r: DraftRecord): DuplicateInfo | null {
		if (r.excluded) return null;
		const kind = this.kindOf(r);
		const out: DuplicateInfo['existing'] = [];
		const seen = new Set<string>();
		const push = (record: ExistingRecord, reason: MatchReason, score: number) => {
			if (seen.has(record.id)) return;
			seen.add(record.id);
			out.push({ record, reason, score });
		};
		const id = r.values.id?.trim();
		if (id && this.existingById.has(id)) push(this.existingById.get(id)!, 'id', 1);
		const src = r.values.externalId?.trim().toLocaleLowerCase();
		if (src && this.existingBySource.has(src)) push(this.existingBySource.get(src)!, 'source', 1);
		const ident = this.identifierOf(r);
		if (ident && this.existingByIdent.has(ident)) push(this.existingByIdent.get(ident)!, 'identifier', 1);
		const name = (r.values.name ?? '').trim();
		const n = normName(name);
		if (n) {
			const dir = this.directoryOf(r);
			const dirId = dir.status === 'existing' ? dir.id : undefined;
			for (const e of this.existingByNorm.get(n) ?? []) {
				if (kind && e.kind !== kind) continue;
				const exact = e.name.trim() === name;
				push(e, dirId && e.directoryId === dirId ? 'directory' : exact ? 'exact' : 'normalized', exact ? 0.98 : 0.95);
			}
			let similar = this.similarCache.get(n);
			if (!similar) {
				similar = this.existingNames.similar(n, SIMILAR, 4);
				this.similarCache.set(n, similar);
			}
			for (const s of similar) if (normName(s.item.name) !== n && (!kind || s.item.kind === kind)) push(s.item, 'similar', s.score);
		}
		let inFile: string | null = null;
		const firstBySource = src ? this.bySource.get(src) : undefined;
		if (firstBySource && firstBySource !== r) inFile = firstBySource.rid;
		else {
			const first = n ? this.byNorm.get(this.normKey(r)) : undefined;
			if (first && first !== r) inFile = first.rid;
		}
		if (!out.length && !inFile) return null;
		return { existing: out.sort((a, b) => b.score - a.score), inFile };
	}

	/** The default decision for a duplicate: skip (never overwrite on a name match alone). */
	defaultDecision(): Decision {
		return { action: 'skip' };
	}

	// ---------- issues ----------

	issues(r: DraftRecord): Issue[] {
		const out: Issue[] = [];
		const L = this.ctx.limits;
		const kind = this.kindOf(r);
		const v = (k: string) => (r.values[k] ?? '').trim();
		const err = (field: string | null, code: string, message: string, fix?: Issue['fix']) => out.push({ field, level: 'error', code, message, fix });
		const warn = (field: string | null, code: string, message: string, fix?: Issue['fix']) => out.push({ field, level: 'warning', code, message, fix });

		if (!this.dest.kind && !kind) {
			const raw = v('kind');
			err('kind', raw ? 'kind.invalid' : 'required', raw ? `“${raw}” is not a kind of entry. Use Character, Location, Organization, Article, Event or Session.` : 'Say what kind of entry this is.');
		}

		for (const f of this.dest.fields) {
			const raw = r.values[f.key] ?? '';
			const val = raw.trim();
			if (!val) {
				if (f.required && !(f.key === 'kind' && !this.dest.kind)) err(f.key, 'required', `${f.label} is required.`);
				continue;
			}
			if (raw !== val && f.type !== 'markdown') warn(f.key, 'whitespace', 'Has spaces at the start or end.', { value: val, label: 'Trim spaces' });
			if (looksLikeFormula(val) && f.type !== 'markdown') warn(f.key, 'formula', 'Looks like a spreadsheet formula. It will be imported as plain text and never run.');
			if (f.max && val.length > f.max) {
				const cut = val.slice(0, f.max).replace(/\s+\S*$/, '').trim() || val.slice(0, f.max);
				err(f.key, 'too-long', `${f.label} is ${val.length.toLocaleString('en')} characters; the limit is ${f.max.toLocaleString('en')}.`, f.type === 'markdown' ? undefined : { value: cut, label: `Shorten to ${f.max} characters` });
			}
			switch (f.type) {
				case 'text':
					if (/[\r\n]/.test(val) && f.key === 'name') err(f.key, 'line-break', 'Names fit on one line.', { value: val.replace(/\s*[\r\n]+\s*/g, ' '), label: 'Join the lines' });
					else if (looksLikeHtml(val)) warn(f.key, 'html', 'Contains HTML tags; they will be removed.');
					break;
				case 'markdown':
					if (looksLikeHtml(val)) warn(f.key, 'html', 'Contains HTML. It will be converted to Markdown, and scripts and unsupported tags removed.');
					break;
				case 'visibility':
					if (!parseVisibility(val)) err(f.key, 'visibility.invalid', `“${val}” is not a visibility. Use GM or Players.`, { value: this.options.visibility === 'gm' ? 'GM' : 'Players', label: `Use the default (${this.options.visibility === 'gm' ? 'GM' : 'Players'})` });
					break;
				case 'boolean':
					if (parseBoolean(val) === null) err(f.key, 'boolean.invalid', `“${val}” is not yes or no.`);
					break;
				case 'number': {
					if (parseNumber(val) === null) {
						const std = standardNumber(val);
						err(f.key, 'number.invalid', `“${val}” is not a number.`, std !== null ? { value: std, label: `Use ${std}` } : undefined);
					}
					break;
				}
				case 'date': {
					if (!isIsoDate(val)) {
						const std = standardDate(val, this.options.dayFirst);
						err(
							f.key,
							'date.invalid',
							std?.ambiguous ? `“${val}” could be read two ways; it reads as ${std.iso} (${this.options.dayFirst ? 'day first' : 'month first'}).` : `“${val}” is not a date (YYYY-MM-DD).`,
							std ? { value: std.iso, label: `Use ${std.iso}` } : undefined
						);
					}
					break;
				}
				case 'choice': {
					const opts = f.accepted ?? [];
					if (opts.length && !opts.includes(val)) {
						const ci = opts.find((o) => o.toLocaleLowerCase() === val.toLocaleLowerCase());
						const fieldErr = f.key === 'role' ? warn : err;
						fieldErr(f.key, 'choice.invalid', `“${val}” is not one of: ${opts.join(', ')}.${f.key === 'role' ? ' NPC is used.' : ''}`, ci ? { value: ci, label: `Use ${ci}` } : undefined);
					}
					break;
				}
				case 'tags': {
					const tags = splitTags(val);
					const unique = uniqueTags(tags);
					if (unique.length < tags.length) warn(f.key, 'tags.repeated', 'Has the same tag more than once.', { value: unique.join(', '), label: 'Remove repeated tags' });
					if (unique.length > L.tagMax) warn(f.key, 'tags.too-many', `Has ${unique.length} tags; only the first ${L.tagMax} are kept.`);
					const long = unique.filter((t) => t.length > L.tagLength);
					if (long.length) warn(f.key, 'tags.too-long', `Tags are cut at ${L.tagLength} characters (${long[0].slice(0, 20)}…).`);
					break;
				}
				case 'image': {
					const file = val.split(/[\\/]/).pop()!.toLocaleLowerCase();
					if (/^https?:\/\//i.test(val)) warn(f.key, 'image.external', 'Images from the web are not downloaded. Upload the image to the campaign first and use its file name.');
					else if (!this.images.has(file)) warn(f.key, 'image.missing', `No uploaded image is called “${val}”. The image will be left out.`);
					break;
				}
				case 'scope':
					if (!/^(world|campaign)$/i.test(val)) err(f.key, 'scope.invalid', `“${val}” is not a scope. Use World or Campaign.`);
					break;
				case 'identifier': {
					const s = readIdentifier(val);
					if (typeof s !== 'string') {
						err(f.key, 'identifier.invalid', `“${val}” can’t be a unique identifier: use lowercase letters, numbers and underscores.`, { value: '', label: 'Make one from the name' });
						break;
					}
					if (s !== val) warn(f.key, 'identifier.tidied', `Unique identifiers use lowercase letters, numbers and underscores: this one becomes “${s}”.`, { value: s, label: `Use ${s}` });
					const first = this.byIdent.get(s);
					if (first && first !== r) err(f.key, 'identifier.duplicate-file', `An entry with the unique identifier '${s}' is already in this file (row ${first.row}). Please choose a different identifier.`);
					const taken = this.existingByIdent.get(s);
					if (taken && taken.id !== v('id')) warn(f.key, 'identifier.duplicate', `An entry with the unique identifier '${s}' already exists (“${taken.name}”). Update that entry, or choose a different identifier; a new entry would get “${s}_2”.`);
					break;
				}
				case 'id':
					if (f.key === 'id' && !this.existingById.has(val)) err(f.key, 'id.unknown', `No record has the ID “${val}”. Clear it to create a new record.`, { value: '', label: 'Clear the ID' });
					break;
				case 'reference':
				case 'references':
					break;
			}
		}

		// character player: an account in this campaign
		if (kind === 'character' && v('player') && !this.players.has(v('player').toLocaleLowerCase()) && !this.players.has(normName(v('player'))))
			warn('player', 'player.unknown', `No player account “${v('player')}” in this campaign. The character will have no player.`, { value: '', label: 'Clear the player' });

		// events: a calendar and a date in it
		if (kind === 'event' && v('calendar')) {
			const cal = this.calendarFor(v('calendar'));
			if (!cal) err('calendar', 'calendar.unknown', `No calendar “${v('calendar')}”.`, this.ctx.calendars.length === 1 ? { value: this.ctx.calendars[0].name, label: `Use ${this.ctx.calendars[0].name}` } : undefined);
			else if (v('date')) {
				const d = parseWorldDate(v('date'), cal.detail.months);
				const problem = d ? validateDate(cal.detail, d) : `“${v('date')}” is not a date in ${cal.name} (year-month-day).`;
				if (problem) err('date', 'date.invalid', problem);
			}
		}

		// directory
		const dir = this.directoryOf(r);
		const dirField = v('directory') ? 'directory' : v('childDirectory') ? 'childDirectory' : 'parentDirectory';
		if (dir.status === 'blocked') err(dirField, 'directory.unresolved', dir.reason, dir.suggestion ? { value: `World / ${dir.suggestion.path}`, label: `Use ${dir.suggestion.path}` } : undefined);
		else if (dir.status === 'archived') err(dirField, 'directory.archived', `“${dir.path}” is archived. Restore it in Directory Manager first, or pick another directory.`);
		else if (dir.status === 'create') warn(dirField, 'directory.new', `“${dir.missing.join(' / ')}” will be created${dir.parentId ? ` in ${this.dirById.get(dir.parentId)?.path}` : ''}.`);

		// ((Name)) links in the text: each must name one entry
		for (const key of ['body']) {
			const text = r.values[key];
			if (!text || (!text.includes('((') && !text.includes('[['))) continue;
			const links = resolveTitleLinks(text, this.linkIndex());
			for (const a of links.ambiguous.slice(0, 3))
				warn(
					key,
					'link.ambiguous',
					`“${a.name}” is the name of ${a.candidates.length} entries: ${a.candidates
						.slice(0, 4)
						.map((c) => `${c.path || 'World'} (${c.slug ?? 'no identifier yet'})`)
						.join(', ')}. Write ((identifier|${a.name})) to pick one; until then it stays plain text.`
				);
			const missing = [...new Set(links.unresolved)];
			if (missing.length)
				warn(
					key,
					'link.missing',
					`No entry is called ${missing
						.slice(0, 4)
						.map((m) => `“${m}”`)
						.join(', ')}${missing.length > 4 ? ` and ${missing.length - 4} more` : ''}. ${missing.length === 1 ? 'That link stays' : 'Those links stay'} plain text.`
				);
		}

		// references
		for (const ref of this.refsOf(r)) {
			const res = this.resolveRef(ref.text, ref.field.refKinds ?? [], r);
			if (res.status === 'missing') {
				const required = ref.field.required;
				(required ? err : warn)(
					ref.field.key,
					'reference.missing',
					`Nothing called “${res.name}” was found${ref.field.refKinds?.length ? ` (${ref.field.refKinds.join(' or ')})` : ''}.${required ? '' : ' The link will be left out unless you resolve it.'}`,
					res.suggestions.length === 1 && ref.field.type === 'reference' ? { value: res.suggestions[0].name, label: `Use ${res.suggestions[0].name}` } : undefined
				);
			}
			if (ref.type && !this.relationType(ref.type) && ref.field.key === 'related')
				warn(ref.field.key, 'relation.type', `“${ref.type}” is not a relationship type here; the link is created as a free-text relation.`);
			if (res.status === 'import' && res.rid === r.rid) warn(ref.field.key, 'reference.self', 'A record cannot point at itself; the link will be left out.');
		}
		return out;
	}

	calendarFor(text: string) {
		return this.calendars.get(text.trim()) ?? this.calendarsByNorm.get(normName(text)) ?? null;
	}

	playerFor(text: string) {
		return this.players.get(text.trim().toLocaleLowerCase()) ?? this.players.get(normName(text)) ?? null;
	}

	existing(id: string) {
		return this.existingById.get(id) ?? null;
	}

	directory(id: string) {
		return this.dirById.get(id) ?? null;
	}
}

/** One record's overall state. */
export function statusOf(r: DraftRecord, issues: Issue[], dup: DuplicateInfo | null, decision: Decision | undefined): RecordStatus {
	if (r.excluded) return 'excluded';
	if (issues.some((i) => i.level === 'error')) return 'error';
	if (dup && (!decision || decision.action === 'skip' || decision.action === 'manual')) return 'duplicate';
	if (issues.length) return 'warning';
	return 'valid';
}

/** What happens to a record when the import runs. */
export type PlannedAction = 'create' | 'update' | 'merge' | 'skip' | 'excluded' | 'error';

export function plannedAction(status: RecordStatus, dup: DuplicateInfo | null, decision: Decision | undefined): PlannedAction {
	if (status === 'excluded') return 'excluded';
	if (status === 'error') return 'error';
	if (!dup) return 'create';
	const a = decision?.action ?? 'skip';
	if (a === 'update' && decision?.targetId) return 'update';
	if (a === 'merge' && decision?.targetId) return 'merge';
	if (a === 'create' || a === 'rename') return 'create';
	return 'skip';
}
