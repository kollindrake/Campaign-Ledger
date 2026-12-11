import { error, json } from '@sveltejs/kit';
import { importGuard } from '#lib/server/imports/guard';
import { addChunk, beginImport, cancelImport, commitImport } from '#lib/server/imports/commit';
import { destinationsFor, importLimits } from '#lib/server/imports/context';
import { deletePreset, presetsOf, savePreset, summary } from '#lib/server/imports/presets';

// The import wizard's server calls, one JSON POST per step:
//   begin   {importId, destination, options, total, file, mapping, columns}
//   chunk   {importId, offset, records, decisions}   (in batches, in order)
//   commit  {importId, confirmOverwrite}             (checks again, writes in one transaction)
//   cancel  {importId}
//   preset.save {name, destination, mapping} / preset.delete {id}
// Every call checks the viewer may import (importGuard): Players, Assistant
// Game Masters without the permission and GMs previewing as players get 404.
export const POST = async ({ params, locals, request }) => {
	const { data, campaign, viewer } = importGuard(params.campaign, locals.viewer);
	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		error(400, 'Expected JSON');
	}
	const fail = (r: { error: string; status?: number }, extra: object = {}) => json({ error: r.error, ...extra }, { status: r.status ?? 400 });
	switch (body.op) {
		case 'begin': {
			const r = beginImport(campaign, viewer, body, importLimits().maxRecords);
			if ('error' in r) return fail(r);
			return json('done' in r ? { done: summary(r.done) } : { ok: true });
		}
		case 'chunk': {
			const dests = destinationsFor(data, campaign);
			const r = addChunk(campaign, viewer, body, (key) => {
				const d = dests.find((x) => x.key === key);
				return d ? new Set(d.fields.map((f) => f.key)) : null;
			});
			if ('error' in r) return fail(r);
			return json(r);
		}
		case 'commit': {
			const r = commitImport(campaign, viewer, { importId: String(body.importId ?? ''), confirmOverwrite: body.confirmOverwrite === true });
			if ('error' in r) return fail(r, 'problems' in r ? { problems: r.problems } : {});
			return json({ run: summary(r.run) });
		}
		case 'cancel':
			return json({ cancelled: cancelImport(campaign, viewer, String(body.importId ?? '')) });
		case 'preset.save': {
			const r = savePreset(campaign, viewer, String(body.name ?? ''), String(body.destination ?? ''), body.mapping);
			if ('error' in r) return fail(r);
			return json({ ...r, presets: presetsOf(data, campaign) });
		}
		case 'preset.delete':
			deletePreset(campaign, String(body.id ?? ''));
			return json({ presets: presetsOf(data, campaign) });
		default:
			error(400, 'Unknown operation');
	}
};
