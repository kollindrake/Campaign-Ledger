import { error } from '@sveltejs/kit';

// Any address inside a campaign that no page answers: a genuine 404, drawn by
// the campaign's 404 page (../+error.svelte) instead of the app's default.
// Real routes are more specific, so they always win over this one.
export const load = () => error(404, 'Not found');
