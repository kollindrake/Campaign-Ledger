import { fieldOrigin } from './templates';
import { FormulaError, parseFormula } from '#lib/formula';
import { applyKit, clampForSave, coerceValue, displayValue, emptyConfig, evaluateProperties, groupBySection, NAME_MAX, parseRangeSyntax, PROPERTY_TYPES, rollRandom, validateRandomSpec } from '#lib/properties';
import { doc } from '#lib/richtext';
import type { Campaign, Entry, EntryKind, EntryProperty, EntryRef, LedgerData, RichBlock, PropertyConfig, PropertyKit, PropertyType, PropertyValue, User, Visibility } from '#lib/types';
import { KINDS, MARKER_ICONS } from '#lib/nav';
import { canView, inScope, isMember, isPublicViewer, may, mayEdit, seesHidden } from './access';
import { entryPath } from './entries';
import { newId } from './relations';
import { db, mutate } from './store';
import { emit } from './webhooks';
import { plainOf, renderDoc, toRef } from './views';
import { editorLookup, withIdLinks, withNameLinks } from './identifiers';

// Properties and property kits: visibility, views and mutation services.

const MAX_PER_ENTRY = 200;

export function canSeeProperty(viewer: User, campaign: Campaign, entry: Entry, p: Pick<EntryProperty, 'visibility'>): boolean {
	return canView(viewer, campaign, entry) && (p.visibility === 'members' || seesHidden(viewer, campaign, entry));
}

/** Edit Entries changes everything; a player may change values (not settings) on a character they play. */
export function canEditValues(viewer: User, campaign: Campaign, entry: Entry): boolean {
	if (!isMember(campaign, viewer) || !canView(viewer, campaign, entry)) return false;
	return mayEdit(viewer, campaign, entry) || (entry.kind === 'character' && entry.character?.playerId === viewer.id);
}

export function propertiesOf(data: LedgerData, entryId: string): EntryProperty[] {
	return data.properties.filter((p) => p.entryId === entryId).sort((a, b) => a.order - b.order);
}

export interface PropertyView {
	id: string;
	name: string;
	type: PropertyType;
	typeLabel: string;
	glyph: string;
	description: string;
	/** formatted for display */
	display: string;
	/** stored value, for editing (null for formulas) */
	value: PropertyValue;
	ref: EntryRef | 'unknown' | null;
	paragraph: RichBlock[] | null;
	error: { code: string; message: string } | null;
	min: number | null;
	max: number | null;
	gmOnly: boolean;
	pinned: boolean;
	icon: string | null;
	options: string[];
	/** settings, GM only (null for players) */
	config: Pick<PropertyConfig, 'formula' | 'random' | 'min' | 'max' | 'defaultValue'> | null;
	kit: string | null;
	order: number;
}

export function propertyViews(data: LedgerData, viewer: User, campaign: Campaign, entry: Entry) {
	const all = propertiesOf(data, entry.id);
	const isGm = mayEdit(viewer, campaign, entry);
	const see = (p: EntryProperty) => canSeeProperty(viewer, campaign, entry, p);
	const evaluated = evaluateProperties(all, { entryName: entry.name, canSee: see });
	let lookup: ReturnType<typeof editorLookup> | undefined;
	const editable = (md: string) => withNameLinks(data, viewer, campaign, md, (lookup ??= editorLookup(data, viewer, campaign)));
	const every: PropertyView[] = all.filter(see).map((p) => {
		const ev = evaluated.get(p.id) ?? { value: p.value, error: null, min: null, max: null };
		let ref: PropertyView['ref'] = null;
		if (p.type === 'entry' && typeof p.value === 'string' && p.value) {
			const t = data.entries.find((e) => e.id === p.value);
			ref = t && canView(viewer, campaign, t) ? toRef(t) : 'unknown';
		}
		const paragraph = p.type === 'paragraph' && typeof p.value === 'string' && p.value ? renderDoc(data, viewer, campaign, doc(p.value), seesHidden(viewer, campaign, entry)) : null;
		return {
			id: p.id,
			name: p.name,
			type: p.type,
			typeLabel: PROPERTY_TYPES[p.type].label,
			glyph: PROPERTY_TYPES[p.type].glyph,
			description: p.description,
			// formatted text as plain words, from what this viewer may read: the source names hidden entries and holds GM secrets
			display: p.type === 'entry' ? '' : p.type === 'paragraph' ? (paragraph ? plainOf(paragraph) : '') : displayValue(ev.value),
			// players never receive raw entry ids they can't see or paragraph source with hidden references
			value: p.type === 'entry' ? (ref && ref !== 'unknown' ? ref.id : null) : p.type === 'paragraph' ? (isGm && typeof p.value === 'string' ? editable(p.value) : null) : p.value,
			ref,
			paragraph,
			error: ev.error,
			min: ev.min,
			max: ev.max,
			gmOnly: p.visibility === 'gm',
			pinned: p.pinned,
			icon: p.icon,
			options: p.options,
			config: isGm ? { formula: p.formula, random: p.random, min: p.min, max: p.max, defaultValue: p.defaultValue } : null,
			kit: isGm ? (fieldOrigin(data, entry, p) ?? (p.kitId ? (data.propertyKits.find((k) => k.id === p.kitId)?.name ?? null) : null)) : null,
			order: p.order
		};
	});
	// a field pointing at an entry that isn't public would tell visitors there is one
	const views = isPublicViewer(viewer) ? every.filter((v) => v.ref !== 'unknown') : every;
	return {
		groups: groupBySection(views),
		pinned: views.filter((v) => v.pinned && v.type !== 'section'),
		count: views.filter((v) => v.type !== 'section').length,
		canEditValues: canEditValues(viewer, campaign, entry),
		canConfigure: isGm
	};
}

/** Properties of other entries that point at this one, for backlinks. */
export function propertyBacklinkIds(data: LedgerData, viewer: User, campaign: Campaign, targetId: string): string[] {
	return data.properties
		.filter((p) => inScope(p, campaign) && p.type === 'entry' && p.value === targetId)
		.filter((p) => {
			const e = data.entries.find((x) => x.id === p.entryId);
			return !!e && canSeeProperty(viewer, campaign, e, p);
		})
		.map((p) => p.entryId);
}

// ---------- reading a property form ----------

const str = (form: FormData, k: string) => String(form.get(k) ?? '').trim();

export function readPropertyConfig(form: FormData): PropertyConfig | { error: string } {
	const type = str(form, 'type') as PropertyType;
	if (!(type in PROPERTY_TYPES)) return { error: 'Pick a property type.' };
	const parsed = parseRangeSyntax(str(form, 'name'));
	const name = parsed.name.replace(/\s+/g, ' ');
	if (!name) return { error: 'Give the property a name.' };
	if (name.length > NAME_MAX) return { error: `Keep the name under ${NAME_MAX} characters.` };
	if (/[{}[\]]/.test(name)) return { error: 'Names can’t contain { } [ or ].' };
	const fields = PROPERTY_TYPES[type].fields;
	const cfg: PropertyConfig = { ...emptyConfig(type, name), description: str(form, 'description').slice(0, 300), visibility: str(form, 'visibility') === 'gm' ? 'gm' : 'members', pinned: form.get('pinned') === 'on' && type !== 'section' };
	const icon = str(form, 'icon');
	cfg.icon = icon && (MARKER_ICONS as string[]).includes(icon) ? icon : null;
	if (fields.includes('min') || fields.includes('max')) {
		cfg.min = parsed.min ?? (str(form, 'min') || null);
		cfg.max = parsed.max ?? (str(form, 'max') || null);
		for (const [label, v] of [['Minimum', cfg.min], ['Maximum', cfg.max]] as const) {
			if (v === null) continue;
			try {
				parseFormula(v);
			} catch (e) {
				return { error: `${label}: ${e instanceof FormulaError ? e.message : 'not a number'}` };
			}
		}
	}
	if (fields.includes('options')) {
		cfg.options = [...new Set(str(form, 'options').split(/[\n,]/).map((o) => o.trim().slice(0, 60)).filter(Boolean))].slice(0, 50);
		if (!cfg.options.length) return { error: 'Add at least one option to choose from.' };
	}
	if (fields.includes('formula')) {
		cfg.formula = str(form, 'formula').slice(0, 500);
		if (!cfg.formula) return { error: 'Write the formula, e.g. {Level} * 2.' };
		try {
			parseFormula(cfg.formula);
		} catch (e) {
			return { error: `Formula: ${e instanceof FormulaError ? e.message : 'not valid'}` };
		}
	}
	if (fields.includes('random')) {
		cfg.random = str(form, 'random').slice(0, 300);
		const err = validateRandomSpec(cfg.random);
		if (err) return { error: err };
	}
	if (fields.includes('defaultValue') && form.has('defaultValue')) {
		const d = coerceValue(type, String(form.get('defaultValue')), cfg.options);
		if ('error' in d) return { error: `Default: ${d.error}` };
		cfg.defaultValue = d.value;
	}
	return cfg;
}

function readValue(data: LedgerData, viewer: User, campaign: Campaign, cfg: PropertyConfig, raw: string | null): { value: PropertyValue } | { error: string } {
	if (cfg.type === 'entry') {
		const id = (raw ?? '').trim();
		if (!id) return { value: null };
		const t = data.entries.find((e) => e.id === id);
		return t && canView(viewer, campaign, t) ? { value: id } : { error: 'Pick an entry from this campaign.' };
	}
	// ((Entry name)) links in a paragraph are stored by id, so they survive renames
	if (cfg.type === 'paragraph' && raw) raw = withIdLinks(data, viewer, campaign, raw);
	return coerceValue(cfg.type, raw, cfg.options);
}

function restrictive(...v: Visibility[]): Visibility {
	return v.includes('gm') ? 'gm' : 'members';
}

function emitProperty(campaign: Campaign, viewer: User, entry: Entry, p: Pick<EntryProperty, 'name' | 'visibility'>, details: Record<string, string | number | boolean | null> = {}) {
	emit({
		campaignId: campaign.id,
		event: 'property.updated',
		actorId: viewer.id,
		subject: { type: 'entry', id: entry.id, name: entry.name, kind: entry.kind, path: entryPath(campaign, entry), visibility: restrictive(entry.visibility, p.visibility), tags: entry.tags ?? [] },
		details: { property: p.name, ...details }
	});
}

const nameTaken = (list: EntryProperty[], name: string, type: PropertyType, exceptId?: string) =>
	type !== 'section' && list.some((p) => p.id !== exceptId && p.type !== 'section' && p.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase());

// ---------- property services ----------

export function addProperty(data: LedgerData, campaign: Campaign, viewer: User, entry: Entry, form: FormData): { id: string } | { error: string } {
	const cfg = readPropertyConfig(form);
	if ('error' in cfg) return cfg;
	const list = propertiesOf(data, entry.id);
	if (list.length >= MAX_PER_ENTRY) return { error: `An entry can have up to ${MAX_PER_ENTRY} properties.` };
	if (nameTaken(list, cfg.name, cfg.type)) return { error: `This entry already has a property called “${cfg.name}”.` };
	let value: PropertyValue = cfg.type === 'random' ? rollRandom(cfg.random) : cfg.defaultValue;
	if (form.has('value') && cfg.type !== 'random') {
		const v = readValue(data, viewer, campaign, cfg, String(form.get('value')));
		if ('error' in v) return v;
		if (v.value !== null || cfg.type === 'checkbox') value = v.value;
	}
	const now = new Date().toISOString();
	const p: EntryProperty = { ...cfg, id: newId('prop'), worldId: entry.worldId, campaignId: entry.campaignId, entryId: entry.id, value, order: list.reduce((m, x) => Math.max(m, x.order), -1) + 1, kitId: null, updatedAt: now, updatedBy: viewer.id };
	if (p.type === 'number' && typeof p.value === 'number') p.value = clampForSave([...list, p], p, p.value, entry.name);
	mutate((d) => d.properties.push(p));
	emitProperty(campaign, viewer, entry, p, { action: 'added' });
	return { id: p.id };
}

/** Change a property's settings and value (GM). */
export function updateProperty(data: LedgerData, campaign: Campaign, viewer: User, entry: Entry, id: string, form: FormData): { ok: true } | { error: string } {
	const list = propertiesOf(data, entry.id);
	const current = list.find((p) => p.id === id);
	if (!current) return { error: 'That property no longer exists.' };
	const cfg = readPropertyConfig(form);
	if ('error' in cfg) return cfg;
	if (nameTaken(list, cfg.name, cfg.type, id)) return { error: `This entry already has a property called “${cfg.name}”.` };
	let value: PropertyValue = cfg.type === current.type ? current.value : cfg.defaultValue;
	if (form.has('value') && cfg.type !== 'formula' && cfg.type !== 'section') {
		const v = readValue(data, viewer, campaign, cfg, String(form.get('value')));
		if ('error' in v) return v;
		value = v.value;
	}
	if (cfg.type === 'random' && value === null) value = rollRandom(cfg.random);
	const next = { ...current, ...cfg, value };
	if (next.type === 'number' && typeof value === 'number') next.value = clampForSave(list.map((p) => (p.id === id ? next : p)), next, value, entry.name);
	mutate((d) => {
		const p = d.properties.find((x) => x.id === id)!;
		Object.assign(p, cfg, { value: next.value, updatedAt: new Date().toISOString(), updatedBy: viewer.id });
	});
	emitProperty(campaign, viewer, entry, next, { action: 'updated' });
	return { ok: true };
}

/** Inline value change: GM, or the player of this character. Settings are untouched. */
export function setPropertyValue(data: LedgerData, campaign: Campaign, viewer: User, entry: Entry, id: string, raw: string | null): { value: PropertyValue } | { error: string } {
	const list = propertiesOf(data, entry.id);
	const p = list.find((x) => x.id === id);
	if (!p || !canSeeProperty(viewer, campaign, entry, p) || !canEditValues(viewer, campaign, entry)) return { error: 'You can’t change that property.' };
	if (p.type === 'formula' || p.type === 'section') return { error: 'That property is calculated.' };
	if (!mayEdit(viewer, campaign, entry) && (p.type === 'paragraph' || p.type === 'entry')) return { error: 'Ask the GM to change that property.' };
	const v = readValue(data, viewer, campaign, p, raw);
	if ('error' in v) return v;
	let value = v.value;
	if (p.type === 'number' && typeof value === 'number') value = clampForSave(list, p, value, entry.name);
	mutate((d) => {
		const x = d.properties.find((y) => y.id === id)!;
		x.value = value;
		x.updatedAt = new Date().toISOString();
		x.updatedBy = viewer.id;
	});
	emitProperty(campaign, viewer, entry, p, p.visibility === 'members' && entry.visibility === 'members' && p.type !== 'paragraph' ? { value: displayValue(value) } : {});
	return { value };
}

export function rerollProperty(data: LedgerData, campaign: Campaign, viewer: User, entry: Entry, id: string) {
	const p = propertiesOf(data, entry.id).find((x) => x.id === id);
	if (!p || p.type !== 'random') return { error: 'Only random properties can be rolled again.' };
	const value = rollRandom(p.random);
	mutate((d) => {
		const x = d.properties.find((y) => y.id === id)!;
		x.value = value;
		x.updatedAt = new Date().toISOString();
		x.updatedBy = viewer.id;
	});
	emitProperty(campaign, viewer, entry, p, { action: 'rerolled' });
	return { value };
}

export function deleteProperty(campaign: Campaign, viewer: User, entry: Entry, id: string): boolean {
	const removed = mutate((d) => {
		const p = d.properties.find((x) => x.id === id && x.entryId === entry.id);
		if (!p) return null;
		d.properties = d.properties.filter((x) => x.id !== id);
		return p;
	});
	if (removed) emitProperty(campaign, viewer, entry, removed, { action: 'removed' });
	return !!removed;
}

export function togglePin(campaign: Campaign, viewer: User, entry: Entry, id: string): boolean {
	return mutate((d) => {
		const p = d.properties.find((x) => x.id === id && x.entryId === entry.id && x.type !== 'section');
		if (!p) return false;
		p.pinned = !p.pinned;
		return true;
	});
}

/** Store a new order. Ids not belonging to the entry are ignored; missing ones keep their relative order after the given ones. */
export function reorderProperties(campaign: Campaign, viewer: User, entry: Entry, ids: string[]) {
	mutate((d) => {
		const mine = d.properties.filter((p) => p.entryId === entry.id).sort((a, b) => a.order - b.order);
		const pos = new Map(ids.map((id, i) => [id, i]));
		const sorted = [...mine].sort((a, b) => (pos.get(a.id) ?? 1e9 + a.order) - (pos.get(b.id) ?? 1e9 + b.order));
		sorted.forEach((p, i) => (p.order = i));
	});
	emitProperty(campaign, viewer, entry, { name: 'order', visibility: 'members' }, { action: 'reordered' });
}

// ---------- property kits ----------

export function canSeeKit(viewer: User, campaign: Campaign, k: PropertyKit) {
	return k.campaignId === campaign.id && isMember(campaign, viewer) && (k.visibility === 'members' || may(viewer, campaign, 'manage_structure') || may(viewer, campaign, 'view_hidden'));
}

/** Kits this viewer can see; archived ones only when asked (the Templates → Property Kits list). */
export function kitsFor(data: LedgerData, viewer: User, campaign: Campaign, kind?: EntryKind, opts: { includeArchived?: boolean } = {}): PropertyKit[] {
	return data.propertyKits
		.filter((k) => canSeeKit(viewer, campaign, k) && (opts.includeArchived || !k.archivedAt) && (!kind || !k.entryKinds.length || k.entryKinds.includes(kind)))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** Read a kit editor form. Property definitions arrive as JSON from the editor and are validated one by one with the same rules as entry properties. */
export function readKitForm(form: FormData): Omit<PropertyKit, 'id' | 'campaignId' | 'createdAt' | 'updatedAt' | 'updatedBy'> | { error: string } {
	const name = str(form, 'name').replace(/\s+/g, ' ');
	if (!name) return { error: 'Give the kit a name.' };
	if (name.length > 80) return { error: 'Keep the name under 80 characters.' };
	const entryKinds = form.getAll('entryKinds').map(String).filter((k): k is EntryKind => k in KINDS);
	let raw: unknown;
	try {
		raw = JSON.parse(String(form.get('properties') ?? '[]'));
	} catch {
		return { error: 'The property list could not be read.' };
	}
	if (!Array.isArray(raw)) return { error: 'The property list could not be read.' };
	if (raw.length > 100) return { error: 'A kit can define up to 100 properties.' };
	const properties: PropertyConfig[] = [];
	const names = new Set<string>();
	for (const [i, item] of raw.entries()) {
		const f = new FormData();
		const o = (item ?? {}) as Record<string, unknown>;
		for (const k of ['name', 'type', 'description', 'visibility', 'icon', 'min', 'max', 'formula', 'random']) if (o[k] !== undefined && o[k] !== null) f.set(k, String(o[k]));
		if (o.pinned) f.set('pinned', 'on');
		if (Array.isArray(o.options)) f.set('options', o.options.map(String).join('\n'));
		if (o.defaultValue !== undefined && o.defaultValue !== null && o.defaultValue !== '') f.set('defaultValue', o.type === 'checkbox' ? (o.defaultValue ? 'on' : '') : String(o.defaultValue));
		const cfg = readPropertyConfig(f);
		if ('error' in cfg) return { error: `Property ${i + 1}${o.name ? ` (${String(o.name)})` : ''}: ${cfg.error}` };
		const key = cfg.type === 'section' ? `§${cfg.name.toLocaleLowerCase()}` : cfg.name.toLocaleLowerCase();
		if (names.has(key)) return { error: `The kit defines “${cfg.name}” twice.` };
		names.add(key);
		properties.push(cfg);
	}
	return { name, description: str(form, 'description').slice(0, 400), entryKinds, properties, visibility: str(form, 'visibility') === 'gm' ? 'gm' : 'members' };
}

export function saveKit(campaign: Campaign, viewer: User, id: string | null, input: Omit<PropertyKit, 'id' | 'campaignId' | 'createdAt' | 'updatedAt' | 'updatedBy'>): string {
	const now = new Date().toISOString();
	return mutate((d) => {
		const existing = id ? d.propertyKits.find((k) => k.id === id && k.campaignId === campaign.id) : undefined;
		if (existing) {
			Object.assign(existing, input, { updatedAt: now, updatedBy: viewer.id });
			return existing.id;
		}
		const k: PropertyKit = { id: newId('kit'), campaignId: campaign.id, ...input, createdAt: now, updatedAt: now, updatedBy: viewer.id };
		d.propertyKits.push(k);
		return k.id;
	});
}

export function deleteKit(campaign: Campaign, id: string): boolean {
	// properties already applied keep their values; they just forget the kit
	return mutate((d) => {
		const before = d.propertyKits.length;
		d.propertyKits = d.propertyKits.filter((k) => !(k.id === id && k.campaignId === campaign.id));
		for (const p of d.properties) if (p.kitId === id) p.kitId = null;
		return d.propertyKits.length < before;
	});
}

export interface KitApplyReport {
	entries: number;
	added: number;
	replaced: number;
	kept: number;
	skipped: number;
}

/**
 * Apply a kit to entries (one, or many in a bulk operation). Only entries the
 * GM can see in this campaign are touched; kits never sync on their own, so
 * re-applying is always an explicit action.
 */
export function applyKitToEntries(data: LedgerData, campaign: Campaign, viewer: User, kitId: string, entryIds: string[], replace: boolean, rng?: () => number): KitApplyReport | { error: string } {
	const kit = data.propertyKits.find((k) => k.id === kitId && k.campaignId === campaign.id);
	if (!kit || !canSeeKit(viewer, campaign, kit)) return { error: 'Pick a property kit from this campaign.' };
	if (kit.archivedAt) return { error: `“${kit.name}” is archived. Restore it before applying it.` };
	const targets = [...new Set(entryIds)].map((id) => data.entries.find((e) => e.id === id)).filter((e): e is Entry => !!e && mayEdit(viewer, campaign, e));
	if (!targets.length) return { error: 'Tick at least one entry.' };
	const report: KitApplyReport = { entries: 0, added: 0, replaced: 0, kept: 0, skipped: entryIds.length - targets.length };
	const now = new Date().toISOString();
	const changed: Entry[] = [];
	mutate((d) => {
		for (const e of targets) {
			const before = d.properties.filter((p) => p.entryId === e.id);
			const r = applyKit(before, kit, { replace, rng, makeId: () => newId('prop'), base: { worldId: e.worldId, campaignId: e.campaignId, entryId: e.id, updatedAt: now, updatedBy: viewer.id } });
			if (!r.added && !r.replaced) {
				report.kept += r.kept;
				continue;
			}
			d.properties = [...d.properties.filter((p) => p.entryId !== e.id), ...r.properties];
			report.entries++;
			report.added += r.added;
			report.replaced += r.replaced;
			report.kept += r.kept;
			changed.push(e);
		}
	});
	for (const e of changed) emitProperty(campaign, viewer, e, { name: kit.name, visibility: kit.visibility }, { action: 'kit applied' });
	return report;
}

/**
 * Apply several kits to several entries in one go. Kits are applied in the
 * order given; a property one kit (or the page) already has is kept, never
 * added twice (applyKit matches by name, sections by heading).
 */
export function applyKitsToEntries(data: LedgerData, campaign: Campaign, viewer: User, kitIds: string[], entryIds: string[], replace: boolean, rng?: () => number): KitApplyReport | { error: string } {
	const ids = [...new Set(kitIds.filter(Boolean))];
	if (!ids.length) return { error: 'Tick at least one property kit.' };
	const total: KitApplyReport = { entries: 0, added: 0, replaced: 0, kept: 0, skipped: 0 };
	const touched = new Set<string>();
	for (const id of ids) {
		const r = applyKitToEntries(db(), campaign, viewer, id, entryIds, replace, rng);
		if ('error' in r) return r;
		total.added += r.added;
		total.replaced += r.replaced;
		total.kept += r.kept;
		total.skipped = Math.max(total.skipped, r.skipped);
		if (r.added || r.replaced) for (const e of entryIds) touched.add(e);
	}
	total.entries = Math.min(touched.size, entryIds.length);
	return total;
}

export function setKitArchived(campaign: Campaign, viewer: User, id: string, archived: boolean): PropertyKit | null {
	return mutate((d) => {
		const k = d.propertyKits.find((x) => x.id === id && x.campaignId === campaign.id);
		if (!k) return null;
		k.archivedAt = archived ? new Date().toISOString() : null;
		k.updatedAt = new Date().toISOString();
		k.updatedBy = viewer.id;
		return k;
	});
}

/** A copy of a kit under a free name ("Name (copy)", "Name (copy 2)", ...). */
export function duplicateKit(campaign: Campaign, viewer: User, id: string): string | null {
	const k = db().propertyKits.find((x) => x.id === id && x.campaignId === campaign.id);
	if (!k) return null;
	const taken = new Set(db().propertyKits.filter((x) => x.campaignId === campaign.id).map((x) => x.name.toLocaleLowerCase()));
	return saveKit(campaign, viewer, null, {
		name: freeName(k.name, taken),
		description: k.description,
		entryKinds: [...k.entryKinds],
		properties: structuredClone(k.properties),
		visibility: k.visibility
	});
}

/** "Name (copy)", then "Name (copy 2)", ... whichever is free (names compared case-insensitively). */
export function freeName(name: string, taken: Set<string>, word = 'copy'): string {
	const stem = name.replace(new RegExp(`\\s*\\(${word}(?: \\d+)?\\)$`), '').slice(0, 64);
	for (let n = 1; ; n++) {
		const candidate = `${stem} (${word}${n === 1 ? '' : ` ${n}`})`;
		if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
	}
}

/** How many live pages carry properties from each kit (all pages: GM-facing counts). */
export function kitUsage(data: LedgerData, kitId: string): number {
	const ids = new Set(data.properties.filter((p) => p.kitId === kitId).map((p) => p.entryId));
	return data.entries.filter((e) => ids.has(e.id) && !e.deletedAt).length;
}

/** Entries that already carry properties from this kit (for "re-apply to …"). */
export function entriesUsingKit(data: LedgerData, viewer: User, campaign: Campaign, kitId: string): string[] {
	const ids = new Set(data.properties.filter((p) => p.kitId === kitId).map((p) => p.entryId));
	return data.entries.filter((e) => ids.has(e.id) && canView(viewer, campaign, e)).map((e) => e.id);
}
