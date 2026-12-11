import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';

/** Map writes are GM-only. Non-members get the usual 404; players get 403. */
export function gmContext(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm') error(403, 'Only the GM can change maps.');
	return ctx;
}

export async function body(request: Request): Promise<Record<string, unknown>> {
	try {
		const v = await request.json();
		if (v && typeof v === 'object') return v as Record<string, unknown>;
	} catch {
		// fall through
	}
	error(400, 'Expected a JSON body.');
}
