import { redirect } from '@sveltejs/kit';

// One deployment is one campaign: there is no list of worlds to switch between.
export const load = () => redirect(308, '/');
