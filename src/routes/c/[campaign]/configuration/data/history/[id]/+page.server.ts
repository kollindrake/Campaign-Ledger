import { error, fail } from '@sveltejs/kit';
import { canOpenRun } from '#lib/server/imports/access';
import { importGuard } from '#lib/server/imports/guard';
import { rollbackImport, rollbackPreview } from '#lib/server/imports/rollback';
import { summary } from '#lib/server/imports/presets';

// One import: what it did, record by record, and rolling it back. Rollback
// removes what the import created and restores what it changed; records
// edited since the import are conflicts, kept unless ticked.
export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = importGuard(params.campaign, locals.viewer);
	const run = data.imports.find((r) => r.id === params.id && r.campaignId === campaign.id);
	if (!run || !canOpenRun(data, viewer, campaign, run)) error(404, 'Not found');
	const live = new Map(data.entries.map((e) => [e.id, e]));
	return {
		run: summary(run),
		options: { visibility: run.options.visibility, createDirectories: run.options.createDirectories },
		startedAt: run.startedAt,
		rolledBackBy: run.rolledBackBy ?? null,
		unresolved: run.unresolved.slice(0, 500),
		unresolvedTotal: run.unresolved.length,
		items: run.items.slice(0, 1000).map((it) => {
			const e = live.get(it.entryId);
			return { row: it.row, entryId: it.entryId, name: e?.name ?? it.name, action: it.action, rolledBack: !!it.rolledBack, exists: !!e && !e.deletedAt };
		}),
		itemTotal: run.items.length,
		preview: rollbackPreview(data, run)
	};
};

export const actions = {
	rollback: async ({ params, locals, request }) => {
		const { campaign, viewer } = importGuard(params.campaign, locals.viewer);
		const form = await request.formData();
		if (form.get('confirm') !== 'on') return fail(400, { error: 'Tick the confirmation to roll back.' });
		const include = new Set(form.getAll('include').map(String));
		const r = rollbackImport(campaign, viewer, params.id, include);
		if ('error' in r) return fail(400, { error: r.error });
		return { rolledBack: { kept: r.kept, removed: r.removed, restored: r.restored } };
	}
};
