import { fail, type RequestEvent } from '@sveltejs/kit';
import { campaignContext } from './context';
import { inScope, may, mayAnywhere, mayEdit, placementBlocked, rowScope } from './access';
import { placeNewPage } from './pages';
import { mutate } from './store';
import { LABEL_MAX, makeRelation, mayEditRelation, newId, readRelationForm } from './relations';
import { CREATABLE } from '#lib/relations';
import type { Entry, EntryKind, Visibility } from '#lib/types';
import { canSeeFolder } from './directory';

type Ev = RequestEvent<{ campaign: string }>;

const NAME_MAX = 80;
const SUMMARY_MAX = 240;

// Form actions shared by the Relations page and the web, so both post to
// themselves and stay on the page after saving.
// Every write needs Edit Entries on both ends (see mayEditRelation), and answers 404 for anything else (same as a missing page).
export const relationActions = {
	create: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!mayAnywhere(viewer, campaign, 'edit_entries')) return fail(404);
		const input = readRelationForm(data, viewer, campaign, await request.formData());
		if ('error' in input) return fail(400, { relationError: input.error });
		const r = makeRelation(data, viewer, input);
		mutate((d) => d.relations.push(r));
		return { relationSaved: r.id };
	},

	update: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!mayAnywhere(viewer, campaign, 'edit_entries')) return fail(404);
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const existing = data.relations.find((r) => r.id === id && inScope(r, campaign));
		if (!existing || !mayEditRelation(data, viewer, campaign, existing)) return fail(404);
		const input = readRelationForm(data, viewer, campaign, form);
		if ('error' in input) return fail(400, { relationError: input.error });
		mutate((d) => {
			const r = d.relations.find((x) => x.id === id)!;
			// values of fields the type no longer has are kept, in case the field comes back
			const t = input.typeId && input.typeId === r.typeId ? d.relationshipTypes.find((x) => x.id === r.typeId) : undefined;
			const kept = t ? Object.fromEntries(Object.entries(r.metadata ?? {}).filter(([k]) => !t.fields.some((f) => f.key === k))) : {};
			Object.assign(r, input, { metadata: { ...kept, ...input.metadata } }, rowScope(d, input.fromId, input.toId), { updatedAt: new Date().toISOString(), updatedBy: viewer.id });
		});
		return { relationSaved: id };
	},

	remove: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!mayAnywhere(viewer, campaign, 'edit_entries')) return fail(404);
		const id = String((await request.formData()).get('id') ?? '');
		if (!data.relations.some((r) => r.id === id && inScope(r, campaign) && mayEditRelation(data, viewer, campaign, r))) return fail(404);
		mutate((d) => (d.relations = d.relations.filter((r) => r.id !== id)));
		return { relationRemoved: 1 };
	},

	bulk: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!mayAnywhere(viewer, campaign, 'edit_entries')) return fail(404);
		const form = await request.formData();
		const op = String(form.get('op') ?? '');
		const ids = new Set(form.getAll('ids').map(String));
		const targets = data.relations.filter((r) => ids.has(r.id) && inScope(r, campaign) && mayEditRelation(data, viewer, campaign, r));
		if (!targets.length) return fail(400, { bulkError: 'Tick at least one relation first.' });
		if (!['share', 'hide', 'remove'].includes(op)) return fail(400, { bulkError: 'Choose what to do with the ticked relations.' });
		// hiding one from yourself would lose it
		if (op === 'hide' && !mayAnywhere(viewer, campaign, 'view_hidden')) return fail(400, { bulkError: 'You need View GM-only Content to keep relations from players.' });
		const now = new Date().toISOString();
		mutate((d) => {
			if (op === 'remove') d.relations = d.relations.filter((r) => !targets.includes(r));
			else
				for (const r of targets) {
					r.visibility = op === 'share' ? 'members' : 'gm';
					r.updatedAt = now;
					r.updatedBy = viewer.id;
				}
		});
		return { bulkDone: op, bulkCount: targets.length };
	},

	/** A new entry with just a name, kind and summary, optionally related to an existing entry in the same step. */
	createEntry: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!mayAnywhere(viewer, campaign, 'create_entries')) return fail(404);
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim().replace(/\s+/g, ' ');
		const summary = String(form.get('summary') ?? '').trim().replace(/\s+/g, ' ');
		const kind = String(form.get('kind') ?? '') as EntryKind;
		const visibility: Visibility = form.get('shared') === 'on' ? 'members' : 'gm';
		if (!name) return fail(400, { entryError: 'Give the new entry a name.' });
		if (name.length > NAME_MAX || summary.length > SUMMARY_MAX) return fail(400, { entryError: `Keep the name under ${NAME_MAX} and the summary under ${SUMMARY_MAX} characters.` });
		if (!CREATABLE.includes(kind)) return fail(400, { entryError: 'Pick a kind for the new entry.' });

		const otherId = String(form.get('relateTo') ?? '');
		const other = otherId ? data.entries.find((e) => e.id === otherId) : undefined;
		const label = String(form.get('label') ?? '').trim().replace(/\s+/g, ' ');
		if (otherId && (!other || !mayEdit(viewer, campaign, other))) return fail(400, { entryError: 'That entry is no longer available.' });
		if (other && !label) return fail(400, { entryError: 'Describe how the new entry relates, or choose “Don’t connect it yet”.' });
		if (label.length > LABEL_MAX) return fail(400, { entryError: `Keep the description under ${LABEL_MAX} characters.` });

		// the directory selector: '' is the World root
		let directoryId: string | null | undefined = undefined;
		if (form.has('directoryId')) {
			directoryId = String(form.get('directoryId') ?? '') || null;
			const dir = directoryId ? data.directories.find((d) => d.id === directoryId && d.worldId === campaign.worldId) : null;
			if (directoryId && (!dir || dir.archivedAt || !canSeeFolder(campaign, viewer, dir))) return fail(400, { entryError: 'That directory is not available.' });
		}

		const placement = placeNewPage(data, campaign, { kind, name, character: kind === 'character' ? { role: 'npc' } : undefined }, { directoryId });
		const blocked = placementBlocked(viewer, campaign, placement.directoryId);
		if (blocked) return fail(400, { entryError: blocked });
		if (visibility === 'gm' && !may(viewer, campaign, 'view_hidden', placement.directoryId)) return fail(400, { entryError: 'You need View GM-only Content to make an entry GM only. Share it with players instead.' });
		const now = new Date().toISOString();
		const entry: Entry = {
			id: newId(campaign.slug.slice(0, 2)),
			...placement,
			kind,
			name,
			summary,
			body: { type: 'doc', content: summary ? [{ type: 'paragraph', content: [{ type: 'text', text: summary }] }] : [] },
			visibility,
			...(kind === 'character' ? { character: { role: 'npc' as const } } : {}),
			createdAt: now,
			updatedAt: now,
			updatedBy: viewer.id
		};
		mutate((d) => {
			d.entries.push(entry);
			if (other)
				d.relations.push(
					makeRelation(d, viewer, {
						fromId: entry.id,
						toId: other.id,
						label,
						reverseLabel: null,
						tone: 'neutral',
						// a relation is never more visible than the new entry
						visibility,
						typeId: null,
						description: '',
						metadata: {}
					})
				);
		});
		return { entryCreated: entry.id, entryName: entry.name };
	}
};
