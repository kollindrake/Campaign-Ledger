import { importGuard } from '#lib/server/imports/guard';
import { destinationsFor, importLimits } from '#lib/server/imports/context';
import { presetsOf } from '#lib/server/imports/presets';
import { directoryOptions, directoryPath } from '#lib/server/directories';

// Campaign Settings → Data Management → Import Data. The page carries only
// what the first steps need; the wizard fetches the full context (existing
// records, directories, calendars) from ./context.json when it starts, so a
// large campaign doesn't make the page itself heavy.
export const load = ({ params, locals, url }) => {
	const { data, campaign } = importGuard(params.campaign, locals.viewer);
	const reuse = url.searchParams.get('reuse');
	const run = reuse ? data.imports.find((r) => r.id === reuse && r.campaignId === campaign.id) : undefined;
	return {
		destinations: destinationsFor(data, campaign),
		directories: directoryOptions(data, campaign.worldId)
			.filter((d) => !d.archived)
			.map((d) => ({ ...d, path: directoryPath(data, d.id).map((x) => x.name).join(' / ') })),
		presets: presetsOf(data, campaign),
		limits: importLimits(),
		reuse: run ? { id: run.id, fileName: run.fileName, destinationKey: run.destination.key, mapping: run.mapping } : null
	};
};
