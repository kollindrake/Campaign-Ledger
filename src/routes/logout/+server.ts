import { redirect } from '@sveltejs/kit';
import { clearSessionCookie } from '#lib/server/auth';

export const POST = async ({ cookies }) => {
	clearSessionCookie(cookies);
	redirect(303, '/login');
};
