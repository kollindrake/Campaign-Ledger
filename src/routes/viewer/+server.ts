import { redirect } from '@sveltejs/kit';

// Demo viewer switcher retired in favor of self-hosted email/password sign-in.
export const POST = async () => {
	redirect(303, '/login');
};
