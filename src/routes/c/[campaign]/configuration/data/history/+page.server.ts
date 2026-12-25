import { importGuard } from '#lib/server/imports/guard';
import { historyRows } from '#lib/server/imports/presets';

// Campaign Settings → Data Management → Import History: the imports into
// this campaign, newest first, that the viewer may open (see canOpenRun).
export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = importGuard(params.campaign, locals.viewer);
	return { rows: historyRows(data, viewer, campaign) };
};
