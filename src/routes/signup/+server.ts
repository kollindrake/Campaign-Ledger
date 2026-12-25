import { redirect } from '@sveltejs/kit';

// There is no public sign-up: whoever has Manage Accounts creates them and send
// invitation links. Old links to the sample sign-up page land on sign in.
export const GET = () => redirect(308, '/login');
