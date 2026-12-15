import { describe, expect, it } from 'vitest';
import { duplicateIdentifierMessage, readIdentifier, suggestIdentifier, uniqueIdentifier } from './identifier';

describe('entry unique identifiers', () => {
	it('suggests lowercase words joined by underscores, without a leading article', () => {
		expect(suggestIdentifier('The Red Olive Grove')).toBe('red_olive_grove');
		expect(suggestIdentifier('Cinder Harbor')).toBe('cinder_harbor');
		expect(suggestIdentifier('A Song of Salt')).toBe('song_of_salt');
		expect(suggestIdentifier('An Old Map, Torn!')).toBe('old_map_torn');
		expect(suggestIdentifier('Ștefan Radu’s Café')).toBe('stefan_radus_cafe');
		expect(suggestIdentifier('Theodora')).toBe('theodora'); // "The" only as a word
		expect(suggestIdentifier('The')).toBe('the'); // nothing left without it
		expect(suggestIdentifier('!!!')).toBe('entry');
		expect(suggestIdentifier('x'.repeat(100))).toHaveLength(80);
	});

	it('adds _2, _3 … when the identifier is taken', () => {
		const taken = new Set(['red_olive_grove', 'red_olive_grove_2']);
		expect(uniqueIdentifier('red_olive_grove', (x) => taken.has(x))).toBe('red_olive_grove_3');
		expect(uniqueIdentifier('The Red Olive Grove', () => false)).toBe('red_olive_grove');
	});

	it('tidies what a person types, and refuses an empty one', () => {
		expect(readIdentifier(' Red Olive-Grove ')).toBe('red_olive_grove');
		expect(readIdentifier('café__no.1')).toBe('cafe_no1');
		expect(readIdentifier('!!!')).toHaveProperty('error');
		expect(readIdentifier('a'.repeat(81))).toHaveProperty('error');
		expect(duplicateIdentifierMessage('red_olive_grove')).toBe("An entry with the unique identifier 'red_olive_grove' already exists. Please choose a different identifier.");
	});
});
