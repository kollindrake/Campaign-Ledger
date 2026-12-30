import { findInfoboxes } from './infobox';
import { imageAttrs, mediaAttrs } from './richtext';
import { mediaKind } from './media';
import type { ImageAttrs, MediaKind } from './types';

// Where a picture is, or goes, in an entry's Markdown. Behind the editor's
// Picture, Video and Audio buttons; the image line itself is read and written by #lib/richtext.

interface Line {
	from: number;
	to: number;
	text: string;
}

function linesOf(text: string): Line[] {
	let n = 0;
	return text.split('\n').map((l) => {
		const line = { from: n, to: n + l.length, text: l };
		n += l.length + 1;
		return line;
	});
}
const lineAt = (lines: Line[], caret: number) => Math.max(0, lines.findIndex((l) => caret <= l.to));

/** The picture on the caret's line, or the video or audio there when one of those is asked for. */
export function findPicture(text: string, caret: number, kind: 'image' | MediaKind = 'image'): { image: ImageAttrs; from: number; to: number } | null {
	const lines = linesOf(text);
	const l = lines[lineAt(lines, caret)];
	const media = kind === 'image' ? null : mediaAttrs(l.text);
	const image = kind === 'image' ? imageAttrs(l.text) : media && mediaKind(media.src) === kind ? media : null;
	return image && { image, from: l.from + /^\s*/.exec(l.text)![0].length, to: l.to };
}

/** Code blocks and infoboxes: a new picture goes after one, never into it. */
function closedRanges(text: string, lines: Line[]): { from: number; to: number }[] {
	const out = findInfoboxes(text);
	let open: { from: number; mark: string } | null = null;
	for (const l of lines) {
		const mark = /^\s*(`{3,}|~{3,})/.exec(l.text)?.[1];
		if (!mark) continue;
		if (!open) open = { from: l.from, mark };
		else if (mark.startsWith(open.mark)) {
			out.push({ from: open.from, to: l.to });
			open = null;
		}
	}
	if (open) out.push({ from: open.from, to: text.length });
	return out;
}

const HEADING = /^\s*#{1,6}\s/;
/** Lines a block never runs across, so a picture stays in the secret, callout or column the caret is in. */
const EDGE = /^\s*(:::.*|\+\+\+\s*)?$/;

/**
 * Where a new picture goes for this caret. One beside the text goes above the
 * caret's paragraph, which then runs beside it; any other goes after it. Under
 * a heading when the caret is on one.
 */
export function pictureSpot(text: string, caret: number, beside: boolean): number {
	const lines = linesOf(text);
	const closed = closedRanges(text, lines).find((r) => caret >= r.from && caret <= r.to);
	if (closed) return closed.to;
	let i = lineAt(lines, caret);
	const line = lines[i];
	if (HEADING.test(line.text)) return line.to;
	// on a container's own first line: before it; on its last: after it
	if (EDGE.test(line.text)) return /^\s*:::\S/.test(line.text) ? line.from : line.to;
	const stop = (l: Line | undefined) => !l || EDGE.test(l.text) || HEADING.test(l.text);
	const step = beside ? -1 : 1;
	while (!stop(lines[i + step])) i += step;
	return beside ? lines[i].from : lines[i].to;
}
