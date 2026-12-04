import { PROPERTY_TYPES } from '#lib/properties';
import { slugify } from '#lib/slug';
import type { PropertyConfig } from '#lib/types';

// Small helpers shared by Templates → Page Templates and Templates → Property
// Kits (the list, preview, import and export). The rules live in
// ./templates and ./properties.

/** Field chips for a list preview. */
export const previewFields = (fields: PropertyConfig[]) =>
	fields.map((f) => ({ name: f.name, glyph: PROPERTY_TYPES[f.type]?.glyph ?? '', section: f.type === 'section', gmOnly: f.visibility === 'gm' }));

/** A JSON file download. */
export function jsonDownload(filename: string, payload: unknown): Response {
	return new Response(JSON.stringify(payload, null, '\t'), {
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'content-disposition': `attachment; filename="${slugify(filename, 'export')}.json"`,
			'cache-control': 'no-store'
		}
	});
}

/** The uploaded file of an Import form, as text (refuses anything large). */
export async function uploadedText(form: FormData): Promise<string | { error: string }> {
	const file = form.get('file');
	if (!(file instanceof File) || !file.size) return { error: 'Choose a .json file exported from Campaign Ledger.' };
	if (file.size > 2_000_000) return { error: 'That file is too large to import (2 MB at most).' };
	return file.text();
}
