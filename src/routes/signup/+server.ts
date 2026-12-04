import { redirect } from '@sveltejs/kit';

// There is no public sign-up: administrators create accounts and send
// invitation links. Old links to the sample sign-up page land on sign in.
export const GET = () => redirect(308, '/login');
