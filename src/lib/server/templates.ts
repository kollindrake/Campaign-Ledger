import { KINDS } from '#lib/nav';
import { applyKit } from '#lib/properties';
import { docFromShorthand, toMarkdown } from '#lib/richtext';
import { slugify } from '#lib/slug';
import type { Campaign, Entry, EntryKind, EntryProperty, LedgerData, PageTemplate, PropertyConfig, PropertyKit, TemplateField, User, Visibility, World } from '#lib/types';
import { freeName, readKitForm, saveKit } from './properties';
import { newId } from './relations';
import { mutate } from './store';

// World page templates (Phase 3). A template gives one kind of page its
// fields (with section headings) and starting text. Pages remember their
// template, and each field value remembers its field by key, so editing a
// template updates every page that uses it without losing a value:
//
// - a new field is added to each page with its default (random ones rolled);
// - a renamed or changed field keeps each page's value;
// - a removed field stays on the pages that have a value, marked for the GM
//   as no longer in the template, until a GM deletes it.
//
// Property kits stay campaign tools that apply fields once; a kit can be
// copied into a world template.

export const TEMPLATE_BODY_MAX = 20_000;

export function templatesOf(data: LedgerData, worldId: string, opts: { kind?: EntryKind; includeArchived?: boolean } = {}): PageTemplate[] {
	return data.templates
		.filter((t) => t.worldId === worldId && (opts.includeArchived || !t.archivedAt) && (!opts.kind || t.kind === opts.kind))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export function templateUsage(data: LedgerData, id: string): number {
	return data.entries.filter((e) => e.templateId === id && !e.deletedAt).length;
}

/** The template a new page of this kind starts with: the directory's default when it fits. */
export function defaultTemplateFor(data: LedgerData, worldId: string, kind: EntryKind, directoryId: string | null): string | null {
	const dir = directoryId ? data.directories.find((d) => d.id === directoryId) : undefined;
	const t = dir?.defaultTemplateId ? data.templates.find((x) => x.id === dir.defaultTemplateId && x.worldId === worldId && !x.archivedAt) : undefined;
	return t && t.kind === kind ? t.id : null;
}

export interface TemplateInput {
	name: string;
	description: string;
	kind: EntryKind;
	fields: TemplateField[];
	body: PageTemplate['body'];
	/** default visibility of new pages; undefined leaves it to the page form */
	visibility?: Visibility;
}

function withKeys(fields: PropertyConfig[], raw: unknown[], existing?: PageTemplate): TemplateField[] {
	const known = new Set(existing?.fields.map((f) => f.key) ?? []);
	const taken = new Set<string>();
	return fields.map((cfg, i) => {
		const asked = String((raw[i] as { key?: unknown } | undefined)?.key ?? '');
		let key = asked && known.has(asked) && !taken.has(asked) ? asked : '';
		if (!key) {
			const base = (cfg.type === 'section' ? 'section-' : '') + slugify(cfg.name, 'field');
			key = base;
			for (let n = 2; taken.has(key) || (known.has(key) && key !== asked); n++) key = `${base}-${n}`;
		}
		taken.add(key);
		return { ...cfg, key };
	});
}

/** Template editor form: name, kind, description, fields as JSON (same rules as kits), starting text as Markdown. */
export function readTemplateForm(data: LedgerData, world: World, form: FormData, existing?: PageTemplate): TemplateInput | { error: string } {
	const kit = readKitForm(form);
	if ('error' in kit) return { error: kit.error.replace(/kit/g, 'template') };
	const kind = (existing?.kind ?? String(form.get('kind') ?? '')) as EntryKind;
	if (!(kind in KINDS)) return { error: 'Pick the kind of page this template is for.' };
	if (templatesOf(data, world.id, { includeArchived: true }).some((t) => t.id !== existing?.id && t.name.toLocaleLowerCase() === kit.name.toLocaleLowerCase()))
		return { error: `This world already has a template called “${kit.name}”.` };
	let raw: unknown[] = [];
	try {
		raw = JSON.parse(String(form.get('properties') ?? '[]'));
	} catch {
		/* readKitForm already refused it */
	}
	const markdown = String(form.get('body') ?? '');
	if (markdown.length > TEMPLATE_BODY_MAX) return { error: 'The starting text is too long.' };
	// starting text is a scaffold: links to pages are not kept
	const body = docFromShorthand(markdown, () => false);
	const vis = String(form.get('defaultVisibility') ?? '');
	const visibility: Visibility | undefined = vis === 'gm' || vis === 'members' ? vis : undefined;
	return { name: kit.name, description: kit.description, kind, fields: withKeys(kit.properties, raw, existing), body, visibility };
}

export function createTemplate(world: World, actorId: string, input: TemplateInput): PageTemplate {
	const now = new Date().toISOString();
	const { visibility, ...rest } = input;
	const t: PageTemplate = { id: newId('tpl'), worldId: world.id, ...rest, ...(visibility ? { visibility } : {}), archivedAt: null, createdAt: now, updatedAt: now, updatedBy: actorId };
	mutate((d) => d.templates.push(t));
	return t;
}

export interface SyncReport {
	pages: number;
	added: number;
	updated: number;
}

/** Bring one page's fields in line with its template. Call inside mutate. */
function syncPage(d: LedgerData, e: Entry, t: PageTemplate, actorId: string, now: string, rng?: () => number): { added: number; updated: number } {
	let added = 0;
	let updated = 0;
	const mine = d.properties.filter((p) => p.entryId === e.id);
	let order = mine.reduce((m, p) => Math.max(m, p.order), -1) + 1;
	const cfgKeys: (keyof PropertyConfig)[] = ['name', 'type', 'description', 'visibility', 'pinned', 'icon', 'min', 'max', 'defaultValue', 'formula', 'options', 'random'];
	for (const f of t.fields) {
		const byKey = mine.find((p) => p.fieldKey === f.key);
		// a field the page already has under the same name (e.g. from a kit) is adopted
		const byName = byKey ? undefined : mine.find((p) => !p.fieldKey && p.type === f.type && p.name.toLocaleLowerCase() === f.name.toLocaleLowerCase());
		const p = byKey ?? byName;
		if (p) {
			const changed = cfgKeys.some((k) => JSON.stringify(p[k]) !== JSON.stringify(f[k])) || p.fieldKey !== f.key;
			if (changed) {
				for (const k of cfgKeys) (p as unknown as Record<string, unknown>)[k] = structuredClone(f[k]);
				p.fieldKey = f.key;
				p.updatedAt = now;
				p.updatedBy = actorId;
				updated++;
			}
			continue;
		}
		const fresh = applyKit([], { id: t.id, properties: [f] }, { replace: false, rng, makeId: () => newId('prop'), base: { worldId: e.worldId, campaignId: e.campaignId, entryId: e.id, updatedAt: now, updatedBy: actorId } }).properties[0];
		const { key: _key, ...cfg } = f;
		d.properties.push({ ...fresh, ...cfg, options: [...f.options], value: fresh.value, kitId: null, fieldKey: f.key, order: order++ } as EntryProperty);
		added++;
	}
	// template order first, then everything else as it was
	const pos = new Map(t.fields.map((f, i) => [f.key, i]));
	const list = d.properties.filter((p) => p.entryId === e.id).sort((a, b) => (pos.get(a.fieldKey ?? '') ?? 1e6 + a.order) - (pos.get(b.fieldKey ?? '') ?? 1e6 + b.order));
	list.forEach((p, i) => (p.order = i));
	return { added, updated };
}

/** Save a template and update every page that uses it. */
export function updateTemplate(id: string, actorId: string, input: TemplateInput, rng?: () => number): SyncReport {
	return mutate((d) => {
		const t = d.templates.find((x) => x.id === id)!;
		Object.assign(t, input, { kind: t.kind, updatedAt: new Date().toISOString(), updatedBy: actorId });
		if (!input.visibility) delete t.visibility;
		const now = new Date().toISOString();
		const report: SyncReport = { pages: 0, added: 0, updated: 0 };
		for (const e of d.entries.filter((x) => x.templateId === id && !x.deletedAt)) {
			const r = syncPage(d, e, t, actorId, now, rng);
			if (r.added || r.updated) report.pages++;
			report.added += r.added;
			report.updated += r.updated;
		}
		return report;
	});
}

/**
 * Give a page a template (or none). Its fields are added; fields it already
 * has keep their values. Empty text starts from the template's text.
 */
export function setPageTemplate(data: LedgerData, actorId: string, entryId: string, templateId: string | null, rng?: () => number): { error: string } | { added: number } {
	const e = data.entries.find((x) => x.id === entryId);
	if (!e) return { error: 'That page no longer exists.' };
	if (templateId) {
		const t = data.templates.find((x) => x.id === templateId);
		if (!t || t.worldId !== e.worldId) return { error: 'That template is not in this world.' };
		if (t.kind !== e.kind) return { error: `“${t.name}” is a template for ${KINDS[t.kind].label.toLocaleLowerCase()}.` };
		if (t.archivedAt && e.templateId !== t.id) return { error: `“${t.name}” is archived. Restore it first.` };
	}
	return mutate((d) => {
		const x = d.entries.find((y) => y.id === entryId)!;
		x.templateId = templateId;
		if (!templateId) return { added: 0 };
		const t = d.templates.find((y) => y.id === templateId)!;
		const now = new Date().toISOString();
		if (!x.body?.content?.length && t.body.content.length) x.body = structuredClone(t.body);
		x.updatedAt = now;
		x.updatedBy = actorId;
		return { added: syncPage(d, x, t, actorId, now, rng).added };
	});
}

export function setTemplateArchived(id: string, actorId: string, archived: boolean) {
	mutate((d) => {
		const t = d.templates.find((x) => x.id === id)!;
		t.archivedAt = archived ? new Date().toISOString() : null;
		t.updatedAt = new Date().toISOString();
		t.updatedBy = actorId;
	});
}

/** Only an unused template can be deleted; one in use is archived instead, so its pages keep it. */
export function deleteTemplate(data: LedgerData, id: string): { error: string } | { ok: true } {
	const n = templateUsage(data, id);
	if (n) return { error: `${n === 1 ? 'One page uses' : `${n} pages use`} this template. Archive it instead.` };
	mutate((d) => {
		d.templates = d.templates.filter((t) => t.id !== id);
		for (const dir of d.directories) if (dir.defaultTemplateId === id) dir.defaultTemplateId = null;
	});
	return { ok: true };
}

/** A new world template with a kit's fields, for one kind. */
export function templateFromKit(data: LedgerData, world: World, actorId: string, kit: PropertyKit, kind: EntryKind): PageTemplate {
	let name = kit.name;
	for (let n = 2; templatesOf(data, world.id, { includeArchived: true }).some((t) => t.name.toLocaleLowerCase() === name.toLocaleLowerCase()); n++) name = `${kit.name} (${n})`;
	return createTemplate(world, actorId, { name, description: kit.description, kind, fields: withKeys(kit.properties, [], undefined), body: { type: 'doc', content: [] } });
}

/** For the GM's property list: the template a field belongs to, or that it has left. */
export function fieldOrigin(data: LedgerData, e: Entry, p: EntryProperty): string | null {
	if (!p.fieldKey) return null;
	const t = e.templateId ? data.templates.find((x) => x.id === e.templateId) : undefined;
	if (t && t.fields.some((f) => f.key === p.fieldKey)) return `Template: ${t.name}`;
	return t ? `No longer in ${t.name}` : 'From a template no longer used';
}

/** A copy of a template (fields, starting text, default visibility) under a free name. Pages are not moved to it. */
export function duplicateTemplate(data: LedgerData, world: World, actorId: string, id: string): PageTemplate | null {
	const t = data.templates.find((x) => x.id === id && x.worldId === world.id);
	if (!t) return null;
	const taken = new Set(templatesOf(data, world.id, { includeArchived: true }).map((x) => x.name.toLocaleLowerCase()));
	return createTemplate(world, actorId, {
		name: freeName(t.name, taken),
		description: t.description,
		kind: t.kind,
		fields: structuredClone(t.fields),
		body: structuredClone(t.body),
		visibility: t.visibility
	});
}

/** Fields of these kits that the template doesn't have yet (same name, or same heading for sections, counts as having it). */
export function kitFieldsMissing(t: Pick<PageTemplate, 'fields'>, kits: PropertyKit[]): PropertyConfig[] {
	const keyOf = (p: { name: string; type: string }) => (p.type === 'section' ? '§' : '') + p.name.toLocaleLowerCase();
	const have = new Set(t.fields.map(keyOf));
	const out: PropertyConfig[] = [];
	for (const k of kits)
		for (const p of k.properties) {
			if (have.has(keyOf(p))) continue;
			have.add(keyOf(p));
			out.push(structuredClone(p));
		}
	return out;
}

/**
 * Copy property kits into a template: their fields are appended (no
 * duplicates) and every page using the template gets them, keeping values.
 */
export function addKitsToTemplate(data: LedgerData, id: string, actorId: string, kits: PropertyKit[]): { added: number; skipped: number; sync: SyncReport } | { error: string } {
	const t = data.templates.find((x) => x.id === id);
	if (!t) return { error: 'That template no longer exists.' };
	if (!kits.length) return { error: 'Tick at least one property kit.' };
	const missing = kitFieldsMissing(t, kits);
	const total = kits.reduce((n, k) => n + k.properties.length, 0);
	if (t.fields.length + missing.length > 100) return { error: 'A template can define up to 100 fields.' };
	const fields = [...t.fields, ...withKeys(missing, [], undefined).map((f) => f)];
	// keys must stay unique next to the existing ones
	const used = new Set(t.fields.map((f) => f.key));
	for (const f of fields.slice(t.fields.length)) {
		let k = f.key;
		for (let n = 2; used.has(k); n++) k = `${f.key}-${n}`;
		f.key = k;
		used.add(k);
	}
	const sync = updateTemplate(t.id, actorId, { name: t.name, description: t.description, kind: t.kind, fields, body: t.body, visibility: t.visibility });
	return { added: missing.length, skipped: total - missing.length, sync };
}

/** Directories whose new pages start with this template (Directory Manager's "default template"). */
export function templateDirectories(data: LedgerData, id: string) {
	return data.directories.filter((d) => d.defaultTemplateId === id && !d.archivedAt);
}

/** Make this template the default for exactly these directories of its world (others keep theirs). */
export function setTemplateDirectories(id: string, directoryIds: string[]) {
	mutate((d) => {
		const t = d.templates.find((x) => x.id === id);
		if (!t) return;
		const want = new Set(directoryIds);
		for (const dir of d.directories) {
			if (dir.worldId !== t.worldId) continue;
			if (want.has(dir.id)) dir.defaultTemplateId = t.id;
			else if (dir.defaultTemplateId === t.id) dir.defaultTemplateId = null;
		}
	});
}

// ---------- import and export ----------

export const TEMPLATE_FORMAT = 'campaign-ledger/page-template';
export const KIT_FORMAT = 'campaign-ledger/property-kit';

export function exportTemplate(t: PageTemplate) {
	return {
		format: TEMPLATE_FORMAT,
		version: 1,
		name: t.name,
		description: t.description,
		kind: t.kind,
		visibility: t.visibility ?? null,
		fields: t.fields.map(({ key: _key, ...f }) => f),
		body: toMarkdown(t.body)
	};
}

export function exportKit(k: PropertyKit) {
	return { format: KIT_FORMAT, version: 1, name: k.name, description: k.description, entryKinds: k.entryKinds, visibility: k.visibility, properties: k.properties };
}

/** The form the kit and template editors post, built from an exported item, so imports go through the same validation. */
export function importForm(item: Record<string, unknown>, name: string): FormData {
	const f = new FormData();
	f.set('name', name);
	f.set('description', String(item.description ?? ''));
	f.set('properties', JSON.stringify(Array.isArray(item.fields) ? item.fields : Array.isArray(item.properties) ? item.properties : []));
	if (typeof item.kind === 'string') f.set('kind', item.kind);
	if (Array.isArray(item.entryKinds)) for (const k of item.entryKinds) f.append('entryKinds', String(k));
	f.set('visibility', item.visibility === 'gm' ? 'gm' : 'members');
	if (item.visibility === 'gm' || item.visibility === 'members') f.set('defaultVisibility', item.visibility);
	f.set('body', typeof item.body === 'string' ? item.body : '');
	return f;
}

/** Read an uploaded export: one item, or a list ({ items: [...] } or a bare array). Only items of `format` are kept. */
export function readExportFile(text: string, format: string): Record<string, unknown>[] | { error: string } {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		return { error: 'That file is not JSON exported from Campaign Ledger.' };
	}
	const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : [raw];
	const items = list.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && (x as { format?: unknown }).format === format);
	if (!items.length) return { error: format === KIT_FORMAT ? 'No property kits in that file.' : 'No page templates in that file.' };
	if (items.length > 200) return { error: 'Import up to 200 at a time.' };
	return items;
}

/** Import exported templates into a world; a clashing name gets " (imported)". */
export function importTemplates(data: LedgerData, world: World, actorId: string, items: Record<string, unknown>[]): { imported: number } | { error: string } {
	const inputs: TemplateInput[] = [];
	const taken = new Set(templatesOf(data, world.id, { includeArchived: true }).map((t) => t.name.toLocaleLowerCase()));
	for (const [i, item] of items.entries()) {
		const base = String(item.name ?? '').trim() || 'Imported template';
		const name = taken.has(base.toLocaleLowerCase()) ? freeName(base, taken, 'imported') : base;
		taken.add(name.toLocaleLowerCase());
		const r = readTemplateForm(data, world, importForm(item, name));
		if ('error' in r) return { error: `Template ${i + 1} (${base}): ${r.error}` };
		inputs.push(r);
	}
	for (const input of inputs) createTemplate(world, actorId, input);
	return { imported: inputs.length };
}

/** Import exported property kits into a campaign; a clashing name gets " (imported)". */
export function importKits(data: LedgerData, campaign: Campaign, viewer: User, items: Record<string, unknown>[]): { imported: number } | { error: string } {
	const taken = new Set(data.propertyKits.filter((k) => k.campaignId === campaign.id).map((k) => k.name.toLocaleLowerCase()));
	const inputs: Exclude<ReturnType<typeof readKitForm>, { error: string }>[] = [];
	for (const [i, item] of items.entries()) {
		const base = String(item.name ?? '').trim() || 'Imported kit';
		const name = taken.has(base.toLocaleLowerCase()) ? freeName(base, taken, 'imported') : base;
		taken.add(name.toLocaleLowerCase());
		const r = readKitForm(importForm(item, name));
		if ('error' in r) return { error: `Kit ${i + 1} (${base}): ${r.error}` };
		inputs.push(r);
	}
	for (const input of inputs) saveKit(campaign, viewer, null, input);
	return { imported: inputs.length };
}
