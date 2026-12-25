// Loads Mozilla PDF.js (pdfjs-dist) in the browser, once, for the rules
// viewer. The library is large, so it is only fetched when a rulebook is
// opened or uploaded. The viewer layer (PDFViewer, find controller, link
// service) reads the core library from globalThis.pdfjsLib, so that is set
// before it is imported.

import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type * as PdfjsLib from 'pdfjs-dist';
import type * as PdfjsViewer from 'pdfjs-dist/web/pdf_viewer.mjs';

export type Pdfjs = { lib: typeof PdfjsLib; viewer: typeof PdfjsViewer };

let loading: Promise<Pdfjs> | null = null;

export function loadPdfjs(): Promise<Pdfjs> {
	loading ??= (async () => {
		const lib = await import('pdfjs-dist');
		lib.GlobalWorkerOptions.workerSrc = workerUrl;
		(globalThis as unknown as { pdfjsLib: typeof PdfjsLib }).pdfjsLib = lib;
		const viewer = await import('pdfjs-dist/web/pdf_viewer.mjs');
		return { lib, viewer };
	})();
	loading.catch(() => (loading = null));
	return loading;
}

/** Where PDF.js fetches its support files (see routes/pdfjs). The version in the path keeps caches honest. */
export function resourceUrls(version: string) {
	const base = `/pdfjs/${encodeURIComponent(version)}`;
	return {
		cMapUrl: `${base}/cmaps/`,
		standardFontDataUrl: `${base}/standard_fonts/`,
		wasmUrl: `${base}/wasm/`,
		iccUrl: `${base}/iccs/`
	};
}

/** Options every rulebook is opened with: no scripts, no eval. */
export function documentOptions(lib: typeof PdfjsLib, url: string | Uint8Array) {
	return {
		...(typeof url === 'string' ? { url } : { data: url }),
		...resourceUrls(lib.version),
		cMapPacked: true,
		isEvalSupported: false,
		enableXfa: false
	};
}
