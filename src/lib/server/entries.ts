import crypto from 'node:crypto';
import { KINDS } from '#lib/nav';
import { doc } from '#lib/richtext';
import type { Entry, EntryKind, Visibility } from '#lib/types';
import { db, mutate } from './store';

export interface EntryFormValues {
	kind: EntryKind;
	name: string;
	summary: string;
	body: string;
	visibility: Visibility;
	gmNote: string;
	characterRole: 'pc' | 'ally' | 'npc';
	characterTitle: string;
}

export type ValidationResult =
	| { ok: true; values: EntryFormValues }
	| { ok: false; message: string; values: EntryFormValues };

const VALID_VISIBILITIES: Visibility[] = ['members', 'gm'];
const VALID_CHAR_ROLES = ['pc', 'ally', 'npc'] as const;

export function parseEntryForm(form: FormData, fallbackKind: EntryKind = 'article'): ValidationResult {
	const rawKind = String(form.get('kind') ?? fallbackKind);
	const kind = (rawKind in KINDS ? rawKind : fallbackKind) as EntryKind;
	const name = String(form.get('name') ?? '').trim();
	const summary = String(form.get('summary') ?? '').trim();
	const body = String(form.get('body') ?? '').replace(/\r\n/g, '\n');
	const rawVisibility = String(form.get('visibility') ?? 'members');
	const visibility = (VALID_VISIBILITIES.includes(rawVisibility as Visibility) ? rawVisibility : 'members') as Visibility;
	const gmNote = String(form.get('gmNote') ?? '').trim();
	const rawRole = String(form.get('characterRole') ?? 'npc');
	const characterRole = (VALID_CHAR_ROLES.includes(rawRole as (typeof VALID_CHAR_ROLES)[number]) ? rawRole : 'npc') as 'pc' | 'ally' | 'npc';
	const characterTitle = String(form.get('characterTitle') ?? '').trim();

	const values: EntryFormValues = { kind, name, summary, body, visibility, gmNote, characterRole, characterTitle };

	if (!(rawKind in KINDS)) return { ok: false, message: 'Pick a valid entry type.', values };
	if (!name) return { ok: false, message: 'Entry name is required.', values };
	if (name.length > 120) return { ok: false, message: 'Entry name must be 120 characters or fewer.', values };
	if (summary.length > 280) return { ok: false, message: 'Summary must be 280 characters or fewer.', values };
	if (body.length > 20000) return { ok: false, message: 'Body text is too long (maximum 20,000 characters).', values };
	if (!VALID_VISIBILITIES.includes(rawVisibility as Visibility)) return { ok: false, message: 'Choose who can see this entry.', values };
	if (gmNote.length > 4000) return { ok: false, message: 'GM note must be 4,000 characters or fewer.', values };
	if (characterTitle.length > 80) return { ok: false, message: 'Character role title must be 80 characters or fewer.', values };

	return { ok: true, values };
}

function makeEntryId(campaignSlug: string, name: string): string {
	const prefix = campaignSlug
		.split('-')
		.map((part) => part[0] ?? '')
		.join('')
		.slice(0, 3) || 'e';
	const slug = name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 24) || 'entry';
	const existing = new Set(db().entries.map((e) => e.id));
	let candidate = `${prefix}-${slug}`;
	while (existing.has(candidate)) {
		candidate = `${prefix}-${slug}-${crypto.randomBytes(2).toString('hex')}`;
	}
	return candidate;
}

export function createEntry(campaignId: string, campaignSlug: string, viewerId: string, values: EntryFormValues): Entry {
	const now = new Date().toISOString();
	const id = makeEntryId(campaignSlug, values.name);
	let created!: Entry;

	mutate((d) => {
		const nextSessionNumber =
			d.entries
				.filter((e) => e.campaignId === campaignId && e.kind === 'session' && !e.deletedAt)
				.reduce((max, e) => Math.max(max, e.session?.number ?? 0), 0) + 1;

		created = {
			id,
			campaignId,
			kind: values.kind,
			name: values.name,
			summary: values.summary,
			body: doc(values.body),
			visibility: values.visibility,
			...(values.kind === 'character'
				? { character: { role: values.characterRole, ...(values.characterTitle ? { title: values.characterTitle } : {}) } }
				: {}),
			...(values.kind === 'session'
				? { session: { number: nextSessionNumber, playedOn: now.slice(0, 10) } }
				: {}),
			createdAt: now,
			updatedAt: now,
			updatedBy: viewerId
		};
		d.entries.push(created);

		if (values.gmNote) {
			d.gmNotes.push({ entryId: id, text: values.gmNote });
		}
	});

	return created;
}

export function updateEntry(campaignId: string, entryId: string, viewerId: string, values: EntryFormValues): Entry | null {
	const now = new Date().toISOString();
	let updated: Entry | null = null;

	mutate((d) => {
		const entry = d.entries.find((e) => e.id === entryId && e.campaignId === campaignId && !e.deletedAt);
		if (!entry) return;

		entry.name = values.name;
		entry.summary = values.summary;
		entry.body = doc(values.body);
		entry.visibility = values.visibility;
		entry.updatedAt = now;
		entry.updatedBy = viewerId;

		if (entry.kind === 'character') {
			entry.character = {
				...(entry.character ?? { role: values.characterRole }),
				role: values.characterRole,
				...(values.characterTitle ? { title: values.characterTitle } : { title: undefined })
			};
		}

		const noteIdx = d.gmNotes.findIndex((n) => n.entryId === entry.id);
		if (values.gmNote) {
			if (noteIdx >= 0) d.gmNotes[noteIdx].text = values.gmNote;
			else d.gmNotes.push({ entryId: entry.id, text: values.gmNote });
		} else if (noteIdx >= 0) {
			d.gmNotes.splice(noteIdx, 1);
		}

		updated = entry;
	});

	return updated;
}
