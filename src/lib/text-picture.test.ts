import { describe, expect, it } from 'vitest';
import { imageToMarkdown } from './richtext';
import { findPicture, pictureSpot } from './text-picture';

const FILE = 'aaaaaaaaaaaaaaaa.png';
/** Mark the caret with | and put P where the picture goes. */
const place = (marked: string, beside = true) => {
	const caret = marked.indexOf('|');
	const text = marked.replace('|', '');
	const at = pictureSpot(text, caret, beside);
	return `${text.slice(0, at)}P${text.slice(at)}`;
};

describe('pictureSpot', () => {
	it('goes above the paragraph for a picture beside the text, after it otherwise', () => {
		expect(place('One.\n\nTwo\nli|nes.\n\nThree.')).toBe('One.\n\nPTwo\nlines.\n\nThree.');
		expect(place('One.\n\nT|wo\nlines.\n\nThree.', false)).toBe('One.\n\nTwo\nlines.P\n\nThree.');
	});
	it('goes under a heading', () => {
		expect(place('## Peo|ple\nText.')).toBe('## PeopleP\nText.');
		expect(place('## People\nTe|xt.')).toBe('## People\nPText.');
	});
	it('stays inside the secret or column the caret is in', () => {
		expect(place(':::secret\nHid|den.\n:::')).toBe(':::secret\nPHidden.\n:::');
		expect(place(':::secret\nHid|den.\n:::', false)).toBe(':::secret\nHidden.P\n:::');
		expect(place(':::columns\nA\n+++\nB|\n:::')).toBe(':::columns\nA\n+++\nPB\n:::');
	});
	it('never lands in a code block or an infobox', () => {
		expect(place('```\nco|de\n```\n\nText.')).toBe('```\ncode\n```P\n\nText.');
		expect(place(':::infobox Box\n| A |B |\n:::\n\nText.'.replace('| A |B |', '\\A|\\'))).toBe(':::infobox Box\n\\A\\\n:::P\n\nText.');
	});
	it('goes at the caret on an empty line or in empty text', () => {
		expect(place('|')).toBe('P');
		expect(place('One.\n\n|')).toBe('One.\n\nP');
	});
});

describe('findPicture', () => {
	const line = imageToMarkdown({ src: FILE, alt: 'The quay', caption: 'At dusk', align: 'right' });
	it('reads the picture on the caret line only', () => {
		const text = `One.\n\n${line}\n\nTwo.`;
		expect(findPicture(text, text.indexOf('quay'))).toEqual({ image: { src: FILE, alt: 'The quay', caption: 'At dusk', align: 'right' }, from: 6, to: 6 + line.length });
		expect(findPicture(text, 2)).toBeNull();
		expect(findPicture('![x](https://example.com/a.png)', 3)).toBeNull();
	});
});
