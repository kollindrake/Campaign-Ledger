// A small multi-page PDF made in code, for scripts/verify-rules.mjs: US Letter
// pages that say which page they are, a contents entry per five pages, the
// word "griffin" on page 19 only, and a link on page 2 that jumps to page 19.

export function rulebookPdf(pages, title) {
	const objects = [];
	const add = (body) => objects.push(body);
	const stream = (text) => `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;
	// 1 catalog, 2 page tree, 3 font, 4 info, 5 outline root, then a page and its content for each page
	const pageId = (n) => 6 + (n - 1) * 2;
	const chapters = Array.from({ length: Math.ceil(pages / 5) }, (_, i) => i * 5 + 1);
	const chapterId = (i) => pageId(pages + 1) + i;
	const linkId = chapterId(chapters.length);
	const hasLink = pages >= 19;

	add('<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R >>');
	add(`<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${pageId(i + 1)} 0 R`).join(' ')}] >>`);
	add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
	add(`<< /Title (${title}) >>`);
	add(`<< /Type /Outlines /Count ${chapters.length} /First ${chapterId(0)} 0 R /Last ${chapterId(chapters.length - 1)} 0 R >>`);
	for (let n = 1; n <= pages; n++) {
		add(
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId(n) + 1} 0 R${hasLink && n === 2 ? ` /Annots [${linkId} 0 R]` : ''} >>`
		);
		const lines = [
			`BT /F1 40 Tf 72 690 Td (Page ${n}) Tj ET`,
			...Array.from({ length: 24 }, (_, i) => `BT /F1 12 Tf 72 ${640 - i * 22} Td (Rule ${n}.${i + 1}: roll two dice and add the skill the Warden names.) Tj ET`)
		];
		if (hasLink && n === 2) lines.push('BT /F1 14 Tf 72 90 Td (See page 19) Tj ET');
		if (n === 19) lines.push('BT /F1 14 Tf 72 662 Td (The griffin guards the pass.) Tj ET');
		add(stream(lines.join('\n')));
	}
	chapters.forEach((n, i) => {
		const siblings = `${i ? ` /Prev ${chapterId(i - 1)} 0 R` : ''}${i < chapters.length - 1 ? ` /Next ${chapterId(i + 1)} 0 R` : ''}`;
		add(`<< /Title (Section at page ${n}) /Parent 5 0 R /Dest [${pageId(n)} 0 R /XYZ null 792 null]${siblings} >>`);
	});
	if (hasLink) add(`<< /Type /Annot /Subtype /Link /Rect [68 84 170 108] /Border [0 0 0] /Dest [${pageId(19)} 0 R /XYZ null 792 null] >>`);

	let out = '%PDF-1.4\n';
	const offsets = objects.map((body, i) => {
		const at = out.length;
		out += `${i + 1} 0 obj\n${body}\nendobj\n`;
		return at;
	});
	const xref = out.length;
	out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
	out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return Buffer.from(out, 'latin1');
}
