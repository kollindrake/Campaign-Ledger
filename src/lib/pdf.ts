// A one-page PDF holding a JPEG image and a title line, written by hand so
// exporting the relations web needs no PDF library (and nothing native).
// Only the standard Helvetica font is used, so the file embeds no fonts.

const enc = new TextEncoder();

/** PDF string literal in WinAnsi: Latin-1 passes through, other characters become close ASCII. */
function pdfText(s: string): string {
	const ascii = s
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/[–—]/g, '-')
		.replace(/…/g, '...')
		.normalize('NFC');
	let out = '';
	for (const ch of ascii) {
		const c = ch.charCodeAt(0);
		if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
		else if (c >= 32 && c < 127) out += ch;
		else if (c >= 160 && c <= 255) out += '\\' + c.toString(8).padStart(3, '0');
		else out += ch.normalize('NFD').replace(/[^\x20-\x7e]/g, '') || '?';
	}
	return `(${out})`;
}

/**
 * Build the PDF. `jpeg` is the image's bytes; width/height its pixel size.
 * The page is A4 (landscape when the image is wider than tall), the image
 * scaled to fit below the title.
 */
export function imagePdf(jpeg: Uint8Array, width: number, height: number, title: string, subtitle: string): Uint8Array {
	const landscape = width >= height;
	const pw = landscape ? 842 : 595;
	const ph = landscape ? 595 : 842;
	const margin = 36;
	const head = 46;
	const scale = Math.min((pw - margin * 2) / width, (ph - margin * 2 - head) / height);
	const iw = width * scale;
	const ih = height * scale;
	const ix = (pw - iw) / 2;
	const iy = margin + (ph - margin * 2 - head - ih) / 2;

	const content = [
		'q',
		`${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${ix.toFixed(2)} ${iy.toFixed(2)} cm`,
		'/Im1 Do',
		'Q',
		'BT',
		`/F2 16 Tf ${margin} ${ph - margin - 14} Td ${pdfText(title)} Tj`,
		'ET',
		'BT',
		`/F1 9 Tf ${margin} ${ph - margin - 30} Td ${pdfText(subtitle)} Tj`,
		'ET'
	].join('\n');

	const objects: (string | Uint8Array)[][] = [
		['<< /Type /Catalog /Pages 2 0 R >>'],
		['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
		[`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> /XObject << /Im1 7 0 R >> >> /Contents 4 0 R >>`],
		[`<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`],
		['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'],
		['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'],
		[`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream']
	];

	const chunks: Uint8Array[] = [];
	let size = 0;
	const push = (p: string | Uint8Array) => {
		const b = typeof p === 'string' ? enc.encode(p) : p;
		chunks.push(b);
		size += b.length;
	};
	push('%PDF-1.4\n');
	const offsets: number[] = [];
	objects.forEach((parts, i) => {
		offsets.push(size);
		push(`${i + 1} 0 obj\n`);
		parts.forEach(push);
		push('\nendobj\n');
	});
	const xref = size;
	push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
	for (const o of offsets) push(`${String(o).padStart(10, '0')} 00000 n \n`);
	push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

	const out = new Uint8Array(size);
	let at = 0;
	for (const c of chunks) (out.set(c, at), (at += c.length));
	return out;
}
