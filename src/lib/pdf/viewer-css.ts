import postcss from 'postcss';

// pdfjs-dist's stylesheet is written for a page of its own: it styles .sidebar
// and .dialog and sets the colour scheme on :root. Once the rulebook reader has
// loaded it, it stays for the rest of the visit and would restyle the campaign
// sidebar. vite.config.ts runs it through this, so it only reaches the reader.

/** The reader element the PDF pages sit in (PdfViewer.svelte). */
const SCOPE = ':where(.pdf-container)';

/** Keep every rule inside the reader, at the same specificity. :root keeps only its variables. */
export function scopeViewerCss(css: string): string {
	const root = postcss.parse(css);
	const visit = (parent: postcss.Container) =>
		parent.each((node) => {
			// a nested rule follows its parent; @keyframes and @property hold no selectors
			if (node.type === 'atrule' && /^(media|supports|layer|container)$/.test(node.name) && node.nodes) visit(node);
			if (node.type !== 'rule') return;
			if (node.selectors.every((s) => s.startsWith(':root'))) node.each((d) => void (d.type === 'decl' && !d.prop.startsWith('--') && d.remove()));
			else node.selectors = node.selectors.map((s) => `${SCOPE} ${s}`);
		});
	visit(root);
	return root.toString();
}
