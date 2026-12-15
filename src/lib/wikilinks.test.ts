import { describe, expect, it } from 'vitest';
import { doc, refIds, toMarkdown } from './richtext';
import { nameLink, nameLookup, resolveTitleLinks, toNameLinks, type LinkTarget } from './wikilinks';

const targets: LinkTarget[] = [
	{
		id: 'w-1a2b3c4d',
		name: 'The Red Olive Grove',
		slug: 'red_olive_grove',
		path: 'Places'
	},
	{
		id: 'w-2b3c4d5e',
		name: 'Cinder Harbor',
		slug: 'cinder_harbor',
		path: 'Places / Harbours'
	},
	{
		id: 'w-3c4d5e6f',
		name: 'Cinder Harbor',
		slug: 'cinder_harbor_2',
		path: 'Ruins'
	},
	{ id: 'w-4d5e6f7a', name: 'Fort (North)', slug: 'fort_north' }
];

describe('((Entry name)) links', () => {
	it('link by display name, with other words, as an embed, and by identifier', () => {
		const r = resolveTitleLinks(
			'Through ((The Red Olive Grove)) and ((the red olive grove|the grove)).\n\n!((The Red Olive Grove))\n\nTo ((cinder_harbor_2|Cinder Harbor)) and ((Fort (North))).',
			targets
		);
		expect(r.text).toBe('Through [[w-1a2b3c4d]] and [[w-1a2b3c4d|the grove]].\n\n![[w-1a2b3c4d]]\n\nTo [[w-3c4d5e6f]] and [[w-4d5e6f7a]].');
		expect(r.unresolved).toEqual([]);
		expect(refIds(doc(r.text)).sort()).toEqual(['w-1a2b3c4d', 'w-1a2b3c4d', 'w-1a2b3c4d', 'w-3c4d5e6f', 'w-4d5e6f7a']);
	});

	it('reports a shared name as ambiguous and a missing one as unresolved, keeping both as text', () => {
		const r = resolveTitleLinks('At ((Cinder Harbor)) near ((Nowhere)).', targets);
		expect(r.ambiguous).toHaveLength(1);
		expect(r.ambiguous[0].name).toBe('Cinder Harbor');
		expect(r.ambiguous[0].candidates.map((c) => c.slug)).toEqual(['cinder_harbor', 'cinder_harbor_2']);
		expect(r.unresolved).toEqual(['Nowhere']);
		const d = doc(r.text);
		expect(refIds(d)).toEqual([]);
		expect(JSON.stringify(d)).toContain('((Cinder Harbor))');
	});

	it('still reads the older [[…]] links, and leaves code and escaped text alone', () => {
		const r = resolveTitleLinks('[[The Red Olive Grove]], [[w-2b3c4d5e|the port]], `((Cinder Harbor))`, \\((The Red Olive Grove))\n\n```\n((The Red Olive Grove))\n```', targets);
		expect(r.text).toBe('[[w-1a2b3c4d]], [[w-2b3c4d5e|the port]], `((Cinder Harbor))`, \\((The Red Olive Grove))\n\n```\n((The Red Olive Grove))\n```');
		// an id the author can't see stays for the parser, which keeps only its label
		expect(resolveTitleLinks('[[w-hidden01|a secret]]', targets).text).toBe('[[w-hidden01|a secret]]');
	});

	it('shows editors names again, with the identifier only where a name is shared', () => {
		const stored = '[[w-1a2b3c4d]], [[w-1a2b3c4d|the grove]], [[w-2b3c4d5e]], [[w-4d5e6f7a]], [[w-unknown1]]\n\n![[w-1a2b3c4d]]';
		const shown = toNameLinks(stored, nameLookup(targets));
		expect(shown).toBe('((The Red Olive Grove)), ((The Red Olive Grove|the grove)), ((cinder_harbor|Cinder Harbor)), ((Fort (North))), [[w-unknown1]]\n\n!((The Red Olive Grove))');
		// and back again to the same ids
		expect(resolveTitleLinks(shown, targets).text).toBe(stored);
	});

	it('keeps the current name after a rename: stored text holds the id', () => {
		const d = doc(resolveTitleLinks('See ((The Red Olive Grove)).', targets).text);
		const renamed = targets.map((t) => (t.id === 'w-1a2b3c4d' ? { ...t, name: 'The Forgotten Olive Grove' } : t));
		expect(toNameLinks(toMarkdown(d), nameLookup(renamed))).toBe('See ((The Forgotten Olive Grove)).');
	});

	it('gives editors an unlinked ((name)) back as typed, so it links once an entry has that name', () => {
		const r = resolveTitleLinks('Off to ((Gullwrack)).', targets);
		const d = doc(r.text);
		expect(refIds(d)).toEqual([]);
		expect(toMarkdown(d)).toBe('Off to ((Gullwrack)).');
		const later = resolveTitleLinks(toMarkdown(d), [...targets, { id: 'w-5e6f7a8b', name: 'Gullwrack' }]);
		expect(later.text).toBe('Off to [[w-5e6f7a8b]].');
	});

	it('builds the text the link menu inserts', () => {
		expect(nameLink(targets[0], false)).toBe('((The Red Olive Grove))');
		expect(nameLink(targets[1], true)).toBe('((cinder_harbor|Cinder Harbor))');
		expect(nameLink({ name: 'A | B', slug: 'a_b' }, false)).toBe('((a_b|A / B))');
		expect(nameLink(targets[0], false, null, true)).toBe('!((The Red Olive Grove))');
	});
});
