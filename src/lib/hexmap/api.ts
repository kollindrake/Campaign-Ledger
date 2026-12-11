import type { CustomTile, TileGroup } from '#lib/types';

// Small fetch wrappers for the map endpoints. Errors carry the server's message.

async function call<T>(url: string, method: string, body?: unknown): Promise<T> {
	const res = await fetch(url, {
		method,
		headers: body === undefined ? undefined : { 'content-type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.message ?? `The server answered ${res.status}.`);
	return data as T;
}

const base = (slug: string) => `/c/${slug}/maps/api`;

export const createMap = (slug: string, input: { name: string; cols: number; rows: number; defaultTile: string }) =>
	call<{ id: string }>(base(slug), 'POST', input);

export const deleteMap = (slug: string, id: string) => call<{ ok: true }>(`${base(slug)}/${id}`, 'DELETE');

export type TileDraft = Partial<Omit<CustomTile, 'campaignId'>> & Pick<CustomTile, 'name' | 'layer'>;

/** Save tiles in small batches so large tilesheets stay under the request size limit. */
export async function saveTiles(slug: string, tiles: TileDraft[], onProgress?: (done: number) => void): Promise<CustomTile[]> {
	const out: CustomTile[] = [];
	for (let i = 0; i < tiles.length; i += 8) {
		const res = await call<{ tiles: CustomTile[] }>(`${base(slug)}/tiles`, 'POST', { tiles: tiles.slice(i, i + 8) });
		out.push(...res.tiles);
		onProgress?.(out.length);
	}
	return out;
}

export const deleteTiles = (slug: string, ids: string[]) => call<{ ok: true }>(`${base(slug)}/tiles`, 'DELETE', { ids });

export const saveGroups = (slug: string, groups: Pick<TileGroup, 'id' | 'name' | 'layer'>[]) =>
	call<{ groups: TileGroup[] }>(`${base(slug)}/groups`, 'PUT', { groups });
