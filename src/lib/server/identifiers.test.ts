import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LedgerData } from '#lib/types';
import { refIds, toMarkdown } from '#lib/richtext';
import { createEntry, readEntryForm, saveEntryText, updateEntry, entryFormValues, withNameLinks } from './entries';
import { canonicalEntryUrl, entryByKey, findEntry, identifierTaken } from './identifiers';
import { identifiersUpgrade } from './identifiers-upgrade';
import { CURRENT_VERSION, migrate } from './migrations';
import { pickableEntries } from './relations';
import { createSeed } from './seed';
import { canView } from './access';
import { renderDoc, entryDetail } from './views';
import { validateLedger } from './db/validate';
import { sidebarTree } from './directory';
import * as store from './store';

// Entry unique identifiers (data version 18) and ((Entry name)) links.

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const tide = () => data.campaigns.find((c) => c.slug === 'ninefold-tide')!;
const entry = (id: string) => data.entries.find((e) => e.id === id)!;
const GM = 'u-ines';
const PLAYER = 'u-dana';
const form = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.append(k, v);
	return f;
};
function create(o: Record<string, string>) {
	const input = readEntryForm(data, user(GM), tide(), form({ kind: 'location', visibility: 'members', ...o }));
	if ('error' in input) return input;
	return createEntry(tide(), user(GM), input);
}
function edit(id: string, o: Record<string, string>) {
	const e = entry(id);
	const input = readEntryForm(data, user(GM), tide(), form({ name: e.name, summary: e.summary, visibility: e.visibility, ...o }), e);
	if ('error' in input) return input;
	return updateEntry(tide(), user(GM), id, input);
}

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	store.__setData(data);
});
afterEach(() => store.__setData(null));

describe('upgrade to version 18', () => {
	it('gives every entry a readable identifier and keeps the old address as a redirect', () => {
		const v17 = structuredClone(data) as unknown as Record<string, unknown> & {
			version: number;
			entries: { id: string; slug: string; worldId: string; name: string }[];
		};
		v17.version = 17;
		// what version 17 stored: dashed slugs, one chosen by hand, two that collide once articles go
		for (const e of v17.entries)
			e.slug = e.name
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-|-$/g, '');
		const quay = v17.entries.find((e) => e.id === 'nt-quay')!;
		quay.slug = 'harbour-front';
		const sabine = v17.entries.find((e) => e.id === 'nt-sabine')!;
		v17.slugRedirects = [];
		const up = migrate(v17 as never)!.data;
		expect(up.version).toBe(CURRENT_VERSION);
		const q = up.entries.find((e) => e.id === 'nt-quay')!;
		expect(q.slug).toBe('harbour_front'); // chosen words are kept
		expect(up.entries.find((e) => e.id === 'nt-vault')!.slug).toBe('drowned_vault'); // generated: made again, no "The"
		expect(up.entries.find((e) => e.id === 'nt-sabine')!.slug).toBe(sabine.slug.replace(/-/g, '_'));
		for (const w of up.worlds) {
			const slugs = up.entries.filter((e) => e.worldId === w.id).map((e) => e.slug);
			expect(new Set(slugs).size).toBe(slugs.length);
			for (const s of slugs) expect(s).toMatch(/^[a-z0-9][a-z0-9_]*$/);
		}
		// every old address still finds its entry
		const campaign = up.campaigns.find((c) => c.slug === 'ninefold-tide')!;
		expect(findEntry(up, campaign, 'harbour-front')).toMatchObject({
			entry: { id: 'nt-quay' },
			canonical: false
		});
		expect(findEntry(up, campaign, 'the-drowned-vault')).toMatchObject({
			entry: { id: 'nt-vault' },
			canonical: false
		});
		// links in stored text point at ids and are untouched
		expect(up.entries.map((e) => JSON.stringify(e.body))).toEqual(data.entries.map((e) => JSON.stringify(e.body)));
		expect(validateLedger(up)).toEqual([]);
	});

	it('is idempotent on identifiers already in the new form', () => {
		const again = identifiersUpgrade(
			structuredClone(data) as unknown as {
				version: number;
				entries: { id: string; worldId: string; name: string; slug: string }[];
			}
		);
		expect(again.entries.map((e) => e.slug)).toEqual(data.entries.map((e) => e.slug));
	});
});

describe('addresses', () => {
	it('opens an entry by identifier; its id and old identifiers move to the identifier', () => {
		const quay = entry('nt-quay');
		expect(quay.slug).toBe('lamplit_quay');
		expect(findEntry(data, tide(), 'lamplit_quay')).toMatchObject({
			entry: { id: 'nt-quay' },
			canonical: true
		});
		expect(findEntry(data, tide(), 'nt-quay')).toMatchObject({
			entry: { id: 'nt-quay' },
			canonical: false
		});
		expect(findEntry(data, tide(), 'nobody_here')).toBeNull();
		const url = new URL('https://x.test/c/ninefold-tide/e/nt-quay/history?v=2');
		expect(canonicalEntryUrl(url, 'nt-quay', quay)).toBe('/c/ninefold-tide/e/lamplit_quay/history?v=2');
		expect(canonicalEntryUrl(new URL('https://x.test/c/ninefold-tide/e/lamplit_quay'), 'lamplit_quay', quay)).toBeNull();
	});

	it('never shows a hidden entry to a player, whatever the address', () => {
		const vault = entryByKey(data, tide(), 'drowned_vault')!;
		expect(vault.id).toBe('nt-vault');
		expect(canView(user(PLAYER), tide(), vault)).toBe(false);
		expect(entryDetail(data, user(PLAYER), tide(), vault.id)).toBeNull();
		// the sidebar sends identifiers for links, and no hidden entry
		const tree = sidebarTree(data, user(PLAYER), tide());
		const rows = [
			...tree.loose,
			...tree.folders.flatMap(function all(f): typeof tree.loose {
				return [...f.entries, ...f.children.flatMap(all)];
			})
		];
		expect(rows.every((r) => r.slug && r.slug === entry(r.id).slug)).toBe(true);
		expect(rows.some((r) => r.id === 'nt-vault')).toBe(false);
	});
});

describe('creating and renaming', () => {
	it('suggests an identifier from the name, or takes a custom one', () => {
		const grove = create({ name: 'The Red Olive Grove' });
		expect(grove).toMatchObject({ slug: 'red_olive_grove' });
		const custom = create({
			name: 'Cinder Harbor',
			identifier: 'Cinder-Harbor Docks'
		});
		expect(custom).toMatchObject({ slug: 'cinder_harbor_docks' });
		// a second grove gets a free identifier when it has none of its own
		expect(create({ name: 'Red Olive Grove' })).toMatchObject({
			slug: 'red_olive_grove_2'
		});
	});

	it('refuses a duplicate identifier, on create and on edit', () => {
		create({ name: 'The Red Olive Grove' });
		expect(create({ name: 'Another Grove', identifier: 'red_olive_grove' })).toEqual({
			error: "An entry with the unique identifier 'red_olive_grove' already exists. Please choose a different identifier."
		});
		expect(edit('nt-quay', { identifier: 'red_olive_grove' })).toEqual({
			error: "An entry with the unique identifier 'red_olive_grove' already exists. Please choose a different identifier."
		});
		expect(identifierTaken(data, tide().worldId, 'red_olive_grove')).toBe(true);
		expect(create({ name: 'x', identifier: '!!!' })).toHaveProperty('error');
	});

	it('keeps the identifier when the name changes; a new identifier keeps the old address working', () => {
		const grove = create({ name: 'The Red Olive Grove' }) as { id: string };
		edit(grove.id, {
			name: 'The Forgotten Olive Grove',
			identifier: 'red_olive_grove'
		});
		expect(entry(grove.id)).toMatchObject({
			name: 'The Forgotten Olive Grove',
			slug: 'red_olive_grove'
		});
		edit(grove.id, { identifier: 'forgotten_grove' });
		expect(entry(grove.id).slug).toBe('forgotten_grove');
		expect(findEntry(data, tide(), 'red_olive_grove')).toMatchObject({
			entry: { id: grove.id },
			canonical: false
		});
		// another entry may take the old identifier later: the live entry wins
		const other = create({
			name: 'Red Olive Grove',
			identifier: 'red_olive_grove'
		}) as { id: string };
		expect(findEntry(data, tide(), 'red_olive_grove')).toMatchObject({
			entry: { id: other.id },
			canonical: true
		});
		expect(entryFormValues(tide(), entry(grove.id)).identifier).toBe('forgotten_grove');
	});
});

describe('((Entry name)) links in entries', () => {
	it('stores ids, shows the current name after a rename, and the editor shows names', () => {
		const grove = create({ name: 'The Red Olive Grove' }) as { id: string };
		expect(saveEntryText(data, tide(), user(GM), 'nt-quay', 'The caravan traveled through ((The Red Olive Grove)) before ((The Lamplit Quay|the quay)).')).toBeNull();
		const quay = entry('nt-quay');
		expect(refIds(quay.body)).toEqual([grove.id, 'nt-quay']);
		edit(grove.id, { name: 'The Forgotten Olive Grove' });
		const shown = renderDoc(data, user(GM), tide(), entry('nt-quay').body);
		expect(JSON.stringify(shown)).toContain('The Forgotten Olive Grove');
		expect(withNameLinks(data, user(GM), tide(), toMarkdown(entry('nt-quay').body))).toBe('The caravan traveled through ((The Forgotten Olive Grove)) before ((The Lamplit Quay|the quay)).');
	});

	it('leaves a shared name unlinked until the identifier picks one', () => {
		create({ name: 'Cinder Harbor' });
		const second = create({ name: 'Cinder Harbor' }) as {
			id: string;
			slug: string;
		};
		expect(second.slug).toBe('cinder_harbor_2');
		expect(saveEntryText(data, tide(), user(GM), 'nt-quay', 'To ((Cinder Harbor)) and ((cinder_harbor_2|Cinder Harbor)).')).toBeNull();
		expect(refIds(entry('nt-quay').body)).toEqual([second.id]);
		// the editor writes the identifier for shared names
		expect(withNameLinks(data, user(GM), tide(), toMarkdown(entry('nt-quay').body))).toBe('To ((Cinder Harbor)) and ((cinder_harbor_2|Cinder Harbor)).');
	});

	it('keeps links to entries a player may not see out of what players receive', () => {
		expect(saveEntryText(data, tide(), user(GM), 'nt-quay', 'See ((The Drowned Vault)) and ((Mags Holloway)).')).toBeNull();
		const asPlayer = JSON.stringify(renderDoc(data, user(PLAYER), tide(), entry('nt-quay').body));
		expect(asPlayer).not.toContain('nt-vault');
		expect(asPlayer).not.toContain('drowned_vault');
		expect(asPlayer).toContain('mags_holloway');
	});

	it('offers the link menu identifiers and directory paths', () => {
		const list = pickableEntries(data, user(GM), tide(), undefined, {
			withPaths: true
		});
		const quay = list.find((e) => e.id === 'nt-quay')!;
		expect(quay.slug).toBe('lamplit_quay');
		expect(quay.path).toBeTruthy();
		expect(pickableEntries(data, user(PLAYER), tide()).some((e) => e.id === 'nt-vault')).toBe(false);
	});
});
