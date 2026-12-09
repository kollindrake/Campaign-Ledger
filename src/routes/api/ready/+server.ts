import { json } from '@sveltejs/kit';
import { storeHealth } from '#lib/server/store';

// Readiness: 200 only when start-up finished (migrations applied, ledger
// loaded), PostgreSQL answers right now and no save has failed; otherwise
// 503. Used by scripts/codespace.sh to wait for start-up, and by reverse proxies. The body says
// only which check failed: no versions, addresses, names or counts.
export async function GET() {
	const h = await storeHealth();
	return json(
		{ status: h.ok ? 'ready' : 'unavailable', checks: { storage: h.ok ? 'ok' : h.detail } },
		{ status: h.ok ? 200 : 503, headers: { 'cache-control': 'no-store' } }
	);
}
