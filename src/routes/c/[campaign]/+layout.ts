import { browser } from '$app/env';
import { loadAllIcons } from '#lib/icons/lucide-all';

// Directory icons picked from the full Lucide set are not in the main bundle:
// load the set before the page draws, so they appear with the page (and
// hydrate cleanly) rather than popping in afterwards.
export const load = async ({ data }) => {
	if (browser && data.extraIcons.length) await loadAllIcons();
	return data;
};
