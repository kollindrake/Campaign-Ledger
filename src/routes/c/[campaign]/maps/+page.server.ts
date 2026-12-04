import { error, fail } from '@sveltejs/kit';
import { can } from '#lib/server/auth/permissions';
import { mapSettings } from '#lib/server/maps/access';
import { manageContext, mapsContext } from '#lib/server/maps/context';
import { createFolder, deleteFolder, setAssistantsManage, setDefaultMap, updateFolder } from '#lib/server/maps/maps';
import { folderViews, mapSummaries } from '#lib/server/maps/views';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer, canManage, role } = mapsContext(params.campaign, locals.viewer);
	const maps = mapSummaries(data, viewer, campaign);
	return {
		maps,
		folders: folderViews(data, campaign, canManage ? null : maps),
		canManage,
		// the Assistant Game Master switch is campaign configuration: Game Masters only
		canConfigure: role === 'gm' && can(viewer, 'system.configure'),
		settings: mapSettings(campaign)
	};
};

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');

export const actions = {
	setDefault: async ({ params, locals, request }) => {
		const { campaign } = manageContext(params.campaign, locals.viewer);
		const id = str((await request.formData()).get('id'));
		if (!setDefaultMap(campaign, id || null)) return fail(400, { error: 'That map can’t be the default (it may be archived or deleted).' });
		return { done: id ? 'Default map set.' : 'Default map cleared.' };
	},
	settings: async ({ params, locals, request }) => {
		const { campaign, viewer, role } = manageContext(params.campaign, locals.viewer);
		if (role !== 'gm' || !can(viewer, 'system.configure')) error(404, 'Not found');
		setAssistantsManage(campaign, (await request.formData()).get('assistantsManage') === 'on');
		return { done: 'Map settings saved.' };
	},
	createFolder: async ({ params, locals, request }) => {
		const { campaign } = manageContext(params.campaign, locals.viewer);
		const f = await request.formData();
		const r = createFolder(campaign, str(f.get('name')), str(f.get('parentId')) || null);
		if ('error' in r) return fail(400, { error: r.error });
		return { done: 'Category added.' };
	},
	updateFolder: async ({ params, locals, request }) => {
		const { campaign } = manageContext(params.campaign, locals.viewer);
		const f = await request.formData();
		const r = updateFolder(campaign, str(f.get('id')), str(f.get('name')), str(f.get('parentId')) || null);
		if ('error' in r) return fail(400, { error: r.error });
		return { done: 'Category saved.' };
	},
	deleteFolder: async ({ params, locals, request }) => {
		const { campaign } = manageContext(params.campaign, locals.viewer);
		if (!deleteFolder(campaign, str((await request.formData()).get('id')))) return fail(404, { error: 'That category no longer exists.' });
		return { done: 'Category deleted. Its maps moved up a level.' };
	}
};
