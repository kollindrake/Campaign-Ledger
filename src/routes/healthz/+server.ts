import { json } from '@sveltejs/kit';
import { storeHealth } from '#lib/server/store';

// Readiness for Docker and reverse proxies: 200 only when the ledger is loaded
// and (with PostgreSQL) the database answers and no save has failed.
// Reveals nothing about campaigns or accounts.
export async function GET() {
	const h = await storeHealth();
	return json({ status: h.ok ? 'ok' : 'unavailable', backend: h.backend, detail: h.detail }, { status: h.ok ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
