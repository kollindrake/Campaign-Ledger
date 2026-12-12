import type { ImportContext, ImportDestination, ImportField } from './schema';
import { toCsv } from './formats/csv';

// Downloadable import templates, generated from the destination's fields (so
// they follow the campaign's templates and kinds as they change). Column
// names are the field labels, which the mapping step matches automatically.

export type TemplateVariant = 'blank' | 'example' | 'directory';

/** What each field accepts, for the template guide next to the download button. */
export function fieldGuide(f: ImportField): string {
	const parts: string[] = [];
	if (f.accepted?.length) parts.push(`One of: ${f.accepted.join(', ')}`);
	else if (f.type === 'number') parts.push('A number');
	else if (f.type === 'date') parts.push('YYYY-MM-DD');
	else if (f.type === 'boolean') parts.push('Yes or No');
	else if (f.type === 'tags') parts.push('Comma-separated');
	else if (f.type === 'markdown') parts.push('Markdown or HTML');
	else if (f.type === 'references') parts.push('Names, separated by ;');
	if (f.max) parts.push(`up to ${f.max.toLocaleString('en')} characters`);
	return parts.join(', ');
}

function examples(dest: ImportDestination, ctx: ImportContext, directoryPath?: string): Record<string, string>[] {
	const dirOf = (fallback: string) => (directoryPath ? `World / ${directoryPath}` : fallback);
	const base = Object.fromEntries(dest.fields.map((f) => [f.key, f.example]));
	const kind = dest.kind;
	const cal = ctx.calendars[0];
	const second: Record<string, string> =
		kind === 'character'
			? { name: 'Arcade Gannon', summary: 'Doctor of the Followers of the Apocalypse', body: 'Quiet, well read, and wary of the Legion.', role: 'Ally', title: 'Doctor', affiliation: '', tags: 'Follower, Medic', visibility: 'Players', externalId: 'chr-002' }
			: kind === 'faction'
				? { name: 'Followers of the Apocalypse', summary: 'Scholars and doctors', body: 'They run the Old Mormon Fort clinic.', tags: 'Faction, Medicine', visibility: 'Players', externalId: 'org-002' }
				: kind === 'session'
					? { name: 'Session 13: The Fort', summary: 'The party reaches the Old Mormon Fort.', number: '13', playedOn: '2026-12-12', visibility: 'Players' }
					: kind === 'event'
						? { name: 'The Battle of the Dam', summary: 'The second battle at the dam.', calendar: cal?.name ?? '', date: '1452-6-1', visibility: 'Players' }
						: { name: 'Brotherhood of Steel', summary: 'Technology preservation faction', body: 'Hidden bunker in the Mojave.', tags: 'Faction, Military', visibility: 'GM', externalId: 'ex-002' };
	const first = { ...base };
	if (kind === 'event') {
		first.calendar = cal?.name ?? '';
		first.name = 'Treaty of Goodsprings';
	}
	if (kind === 'session') first.name = 'Session 12: Primm';
	if (kind === 'character') Object.assign(first, { name: 'Veronica Santangelo', summary: 'Scribe exiled from the Brotherhood', body: 'Cheerful and curious.', role: 'Ally', title: 'Scribe', affiliation: 'Brotherhood of Steel', tags: 'Companion', visibility: 'Players', externalId: 'chr-001', related: '' });
	if (kind === 'faction') Object.assign(first, { name: 'Brotherhood of Steel', summary: 'Technology preservation faction', body: 'Hidden bunker in the Mojave.', tags: 'Faction, Military', visibility: 'GM', externalId: 'org-001', related: '' });
	const rows = [first, { ...base, ...Object.fromEntries(Object.keys(base).map((k) => [k, ''])), ...second }];
	for (const r of rows) {
		r.directory = '';
		r.parentDirectory = r.name ? 'World' : '';
		r.childDirectory = directoryPath ?? (kind === 'character' ? 'Characters' : kind === 'faction' ? 'Organizations' : kind === 'location' ? 'Locations' : '');
		if (directoryPath) {
			r.directory = dirOf('');
			r.parentDirectory = '';
			r.childDirectory = '';
		}
		r.id = '';
		r.image = '';
		r.parent = '';
	}
	return rows;
}

export function templateFor(dest: ImportDestination, ctx: ImportContext, opts: { format: 'csv' | 'json'; variant: TemplateVariant; directoryPath?: string }): { fileName: string; text: string; mime: string } {
	const fields = dest.fields;
	const slug = dest.label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
	const suffix = opts.variant === 'blank' ? 'blank' : opts.variant === 'example' ? 'example' : (opts.directoryPath ?? 'directory').toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-');
	const rows: Record<string, string>[] =
		opts.variant === 'blank'
			? []
			: opts.variant === 'example'
				? examples(dest, ctx)
				: [Object.fromEntries(fields.map((f) => [f.key, f.key === 'directory' ? `World / ${opts.directoryPath ?? ''}` : '']))];
	if (opts.variant === 'directory' && opts.directoryPath) rows.push(...examples(dest, ctx, opts.directoryPath).slice(0, 1));
	const fileName = `campaign-ledger-${slug}-${suffix}.${opts.format}`;
	if (opts.format === 'csv') return { fileName, mime: 'text/csv', text: toCsv([fields.map((f) => f.label), ...rows.map((r) => fields.map((f) => r[f.key] ?? ''))]) };
	const objs = (rows.length ? rows : [Object.fromEntries(fields.map((f) => [f.key, '']))]).map((r) => Object.fromEntries(fields.map((f) => [f.label, r[f.key] ?? ''])));
	return { fileName, mime: 'application/json', text: JSON.stringify(objs, null, 2) + '\n' };
}
