import { json } from '@sveltejs/kit';

// Liveness: the web process is running and answering requests. It checks
// nothing else, so a database outage doesn't make an orchestrator restart a
// healthy process (that is /api/ready's job). Reveals nothing.
export function GET() {
	return json({ status: 'ok' }, { headers: { 'cache-control': 'no-store' } });
}
