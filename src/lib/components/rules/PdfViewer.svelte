<script lang="ts">
	// The rules reader: a PDF viewer built on Mozilla PDF.js (pdfjs-dist) and
	// its viewer layer (PDFViewer, PDFFindController, PDFLinkService), with
	// the app's own toolbar: contents and page thumbnails, page navigation,
	// zoom, page layout, search, download and full screen. Pages are drawn lazily as they
	// scroll into view; the text layer makes them searchable and selectable,
	// and links inside the PDF work. The PDF runs no scripts.
	import { onMount, tick } from 'svelte';
	import 'pdfjs-dist/web/pdf_viewer.css';
	import Icon from '#lib/components/Icon.svelte';
	import { phone } from '#lib/mobile/viewport';
	import { documentOptions, loadPdfjs, readerLinkService, type Pdfjs } from '#lib/pdf/pdfjs';
	import { MIN_SPREAD_WIDTH, PAGE_LAYOUTS, isPageLayout, nextRowStart, rowStart, type PageLayout } from '#lib/pdf/spreads';
	import type { PDFDocumentProxy } from 'pdfjs-dist';
	import type { EventBus, PDFFindController, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';

	interface OutlineNode {
		title: string;
		dest: unknown;
		url: string | null;
		items: OutlineNode[];
	}

	let {
		id,
		title,
		fileUrl,
		backHref,
		gmOnly = false,
		startPage = null,
		find: startFind = ''
	}: {
		/** the rulebook id, for remembering the last page read */
		id: string;
		title: string;
		fileUrl: string;
		backHref: string;
		gmOnly?: boolean;
		/** open at this page (from ?page=) instead of where the reader left off */
		startPage?: number | null;
		/** search for these words once the book is open (?find=, from the phone's Search) */
		find?: string;
	} = $props();

	let shell: HTMLDivElement;
	let container: HTMLDivElement;
	let viewerEl: HTMLDivElement;
	let searchInput = $state<HTMLInputElement>();

	let pdfjs: Pdfjs | null = null;
	let doc = $state.raw<PDFDocumentProxy | null>(null);
	let viewer: PDFViewer | null = null;
	let bus: EventBus | null = null;
	let links: PDFLinkService | null = null;
	let finder: PDFFindController | null = null;

	let status = $state<'loading' | 'ready' | 'error'>('loading');
	let loadError = $state('');
	let progress = $state(0);
	let pageNumber = $state(1);
	let pageInput = $state('1');
	let pagesCount = $state(0);
	let scaleValue = $state('auto');
	let scalePercent = $state(100);
	/** the layout the reader chose; a narrow reader shows a single column until there is room */
	let layout = $state<PageLayout>('single');
	let roomForSpread = $state(true);
	const shownLayout = $derived<PageLayout>(roomForSpread ? layout : 'single');

	let sideOpen = $state(false);
	let sideTab = $state<'outline' | 'pages'>('outline');
	let outline = $state.raw<OutlineNode[]>([]);
	let openNodes = $state<Set<OutlineNode>>(new Set());

	let searchOpen = $state(false);
	let query = $state('');
	let caseSensitive = $state(false);
	let entireWord = $state(false);
	let matchCurrent = $state(0);
	let matchTotal = $state(0);
	let findState = $state<number | null>(null);

	let fullscreen = $state(false);
	/** phones: zoom, download and full screen in a row of their own */
	let viewOpen = $state(false);

	const PRESETS: { value: string; label: string }[] = [
		{ value: 'auto', label: 'Automatic' },
		{ value: 'page-fit', label: 'Whole page' },
		{ value: 'page-width', label: 'Page width' },
		{ value: '0.5', label: '50%' },
		{ value: '0.75', label: '75%' },
		{ value: '1', label: '100%' },
		{ value: '1.25', label: '125%' },
		{ value: '1.5', label: '150%' },
		{ value: '2', label: '200%' },
		{ value: '3', label: '300%' },
		{ value: '4', label: '400%' }
	];
	const isPreset = $derived(PRESETS.some((p) => p.value === scaleValue));

	const storeKey = $derived(`ledger-rules:${id}`);
	function remembered(): { page?: number; scale?: string; layout?: string } {
		try {
			return JSON.parse(localStorage.getItem(storeKey) ?? '{}') ?? {};
		} catch {
			return {};
		}
	}
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	function remember() {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			try {
				localStorage.setItem(storeKey, JSON.stringify({ page: pageNumber, scale: scaleValue, layout }));
			} catch {
				/* private mode */
			}
		}, 400);
	}

	const narrow = () => phone.current;
	/** Phones always read one column, even on their side. */
	const spreadFitsHere = () => !narrow() && container.offsetWidth >= MIN_SPREAD_WIDTH;

	onMount(() => {
		const abort = new AbortController();
		let task: { destroy(): Promise<void> } | null = null;
		let touch: { destroy(): void } | null = null;
		let destroyed = false;

		(async () => {
			try {
				pdfjs = await loadPdfjs();
			} catch {
				status = 'error';
				loadError = 'The PDF reader could not be loaded. Check your connection and reload the page.';
				return;
			}
			if (destroyed) return;
			const { lib, viewer: V } = pdfjs;
			bus = new V.EventBus();
			links = readerLinkService(V, { eventBus: bus, externalLinkTarget: V.LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer nofollow' }, arrivedAt);
			finder = new V.PDFFindController({ eventBus: bus, linkService: links });
			viewer = new V.PDFViewer({
				container,
				viewer: viewerEl,
				eventBus: bus,
				linkService: links,
				findController: finder,
				// no forms or scripts: rulebooks are for reading
				annotationMode: lib.AnnotationMode.ENABLE,
				annotationEditorMode: lib.AnnotationEditorType.DISABLE,
				removePageBorders: false
			});
			links.setViewer(viewer);

			bus.on('pagesinit', () => {
				const saved = remembered();
				if (isPageLayout(saved.layout)) layout = saved.layout;
				roomForSpread = spreadFitsHere();
				viewer!.spreadMode = spreadMode();
				viewer!.currentScaleValue = saved.scale && (PRESETS.some((p) => p.value === saved.scale) || Number(saved.scale) > 0) ? saved.scale : narrow() ? 'page-width' : 'auto';
				const start = startPage ?? saved.page ?? 1;
				if (start > 1 && start <= viewer!.pagesCount) goTo(start);
			});
			bus.on('pagechanging', (e: { pageNumber: number }) => scrolledTo(e.pageNumber));
			bus.on('updateviewarea', () => scrolledTo(viewer!.currentPageNumber));
			bus.on('scalechanging', (e: { scale: number; presetValue?: string }) => {
				scalePercent = Math.round(e.scale * 100);
				scaleValue = e.presetValue ?? String(e.scale);
				remember();
			});
			bus.on('updatefindmatchescount', (e: { matchesCount: { current: number; total: number } }) => {
				matchCurrent = e.matchesCount.current;
				matchTotal = e.matchesCount.total;
			});
			bus.on('updatefindcontrolstate', (e: { state: number; matchesCount: { current: number; total: number } }) => {
				findState = e.state;
				matchCurrent = e.matchesCount.current;
				matchTotal = e.matchesCount.total;
			});

			const loading = lib.getDocument(documentOptions(lib, fileUrl));
			task = loading;
			loading.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
				if (total) progress = Math.min(1, loaded / total);
			};
			let pdf: PDFDocumentProxy;
			try {
				pdf = await loading.promise;
			} catch (e) {
				if (destroyed) return;
				status = 'error';
				const name = (e as { name?: string })?.name;
				loadError =
					name === 'PasswordException'
						? 'This PDF is protected with a password, which the reader can’t open. Ask whoever uploaded it for an unlocked copy.'
						: name === 'InvalidPDFException'
							? 'This file isn’t a readable PDF.'
							: 'The rulebook could not be opened. Check your connection and try again.';
				return;
			}
			if (destroyed) return;
			doc = pdf;
			pagesCount = pdf.numPages;
			viewer.setDocument(pdf);
			links.setDocument(pdf);
			status = 'ready';
			if (startFind.trim()) {
				query = startFind.trim();
				searchOpen = true;
				tick().then(() => find(''));
			}
			pdf.getOutline()
				.then((o) => {
					outline = (o ?? []) as unknown as OutlineNode[];
					if (!outline.length) sideTab = 'pages';
				})
				.catch(() => (sideTab = 'pages'));

			// two-finger pinch zoom on touch screens
			touch = new lib.TouchManager({
				container,
				isPinchingDisabled: () => false,
				onPinching: (origin: number[], prev: number, next: number) => {
					if (prev > 0) viewer?.updateScale({ drawingDelay: 300, scaleFactor: next / prev, origin });
				},
				signal: abort.signal
			});
		})();

		// Contents, the search bar, the window and full screen all change the
		// room for the pages; the size of the container covers every case.
		const resized = new ResizeObserver(() => refit());
		resized.observe(container);

		const onFs = () => (fullscreen = document.fullscreenElement === shell);
		document.addEventListener('fullscreenchange', onFs, { signal: abort.signal });
		window.addEventListener('keydown', onKey, { signal: abort.signal });
		// Ctrl/⌘ + wheel zooms the page, not the browser
		container.addEventListener(
			'wheel',
			(e) => {
				if (!(e.ctrlKey || e.metaKey) || !viewer) return;
				e.preventDefault();
				const steps = e.deltaY < 0 ? 1 : -1;
				viewer.updateScale({ drawingDelay: 300, steps, origin: [e.clientX, e.clientY] });
			},
			{ passive: false, signal: abort.signal }
		);

		return () => {
			destroyed = true;
			clearTimeout(saveTimer);
			abort.abort();
			resized.disconnect();
			touch?.destroy();
			viewer?.cleanup?.();
			task?.destroy();
			doc = null;
		};
	});

	function onKey(e: KeyboardEvent) {
		const mod = e.ctrlKey || e.metaKey;
		const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
		if (mod && e.key.toLowerCase() === 'f') {
			e.preventDefault();
			openSearch();
		} else if (mod && (e.key === '=' || e.key === '+')) {
			e.preventDefault();
			zoom(1);
		} else if (mod && e.key === '-') {
			e.preventDefault();
			zoom(-1);
		} else if (mod && e.key === '0') {
			e.preventDefault();
			setScale('auto');
		} else if (e.key === 'Escape' && searchOpen) {
			closeSearch();
		} else if (!typing && !mod && !e.altKey && viewer) {
			if (e.key === 'n' || e.key === 'j') turn(1);
			else if (e.key === 'p' || e.key === 'k') turn(-1);
			else if (e.key === 'Home' && e.target === document.body) goTo(1);
			else if (e.key === 'End' && e.target === document.body) goTo(pagesCount);
		}
	}

	// ---------- the current page ----------
	// In a two-page layout PDF.js calls the left page of a row the current one
	// after every scroll, even when the reader asked for the right one. So the
	// page asked for is kept here for as long as it is on screen.
	function arrivedAt(n: number) {
		if (pageNumber !== n) {
			pageNumber = n;
			remember();
		}
		pageInput = String(n);
	}
	/** PDF.js reports page `n` after a scroll or a change of size. */
	function scrolledTo(n: number) {
		if (n === pageNumber) return;
		if (shownLayout !== 'single' && spreadFits() && (rowStart(n, shownLayout) === rowStart(pageNumber, shownLayout) || inView(pageNumber))) return;
		arrivedAt(n);
	}
	/** Whether whole rows fit across the reader (nothing to pan sideways). */
	const spreadFits = () => container.scrollWidth <= container.clientWidth;
	function inView(n: number): boolean {
		const box = viewer?.getPageView(n - 1)?.div?.getBoundingClientRect();
		const view = container.getBoundingClientRect();
		return !!box && box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
	}

	function goTo(n: number) {
		if (!viewer || !pagesCount) return;
		const p = Math.min(pagesCount, Math.max(1, Math.round(n)));
		viewer.currentPageNumber = p;
		arrivedAt(p);
	}
	/** Next or previous: a whole row, or one page when zoomed in past the row. */
	function turn(by: 1 | -1) {
		if (shownLayout === 'single' || !spreadFits()) goTo(pageNumber + by);
		else goTo(by > 0 ? nextRowStart(pageNumber, shownLayout) : rowStart(rowStart(pageNumber, shownLayout) - 1, shownLayout));
	}
	function commitPageInput() {
		const n = Number(pageInput);
		if (Number.isFinite(n) && n >= 1) goTo(n);
		else pageInput = String(pageNumber);
	}

	function zoom(steps: number) {
		if (!viewer) return;
		if (steps > 0) viewer.increaseScale({ steps });
		else viewer.decreaseScale({ steps: -steps });
	}
	function setScale(v: string) {
		if (!viewer) return;
		const page = pageNumber;
		viewer.currentScaleValue = v;
		// show one whole spread, not the halves of two
		if (v === 'page-fit' && shownLayout !== 'single') goTo(page);
	}

	// ---------- page layout ----------
	function spreadMode(): number {
		const { NONE, ODD, EVEN } = pdfjs!.viewer.SpreadMode;
		return { single: NONE, spread: ODD, cover: EVEN }[shownLayout];
	}
	/** Puts the pages in the layout there is room for, staying on the current page. */
	function applyLayout() {
		if (!viewer) return;
		const page = pageNumber;
		viewer.spreadMode = spreadMode();
		goTo(page);
	}
	function setLayout(next: PageLayout) {
		if (!viewer || next === layout) return;
		const page = pageNumber;
		const opening = layout === 'single';
		layout = next;
		// Automatic, Whole page and Page width already fit a spread; a fixed zoom may not
		if (opening && !Number.isNaN(Number(scaleValue))) viewer.currentScaleValue = 'page-width';
		arrivedAt(page);
		applyLayout();
		remember();
	}
	/** After the reader changed size: pick the layout again and redo a fitted zoom. */
	function refit() {
		if (!viewer?.pagesCount || !container.offsetWidth) return;
		const page = pageNumber;
		roomForSpread = spreadFitsHere();
		const changed = viewer.spreadMode !== spreadMode();
		if (changed) applyLayout();
		if (Number.isNaN(Number(viewer.currentScaleValue))) viewer.currentScaleValue = viewer.currentScaleValue;
		if (changed) goTo(page);
		else if (shownLayout !== 'single' && spreadFits()) arrivedAt(page);
	}

	// ---------- search ----------
	async function openSearch() {
		searchOpen = true;
		await tick();
		searchInput?.focus();
		searchInput?.select();
	}
	function closeSearch() {
		searchOpen = false;
		bus?.dispatch('findbarclose', { source: null });
		findState = null;
		container?.focus();
	}
	function find(type: '' | 'again' | 'casesensitivitychange' | 'entirewordchange', previous = false) {
		if (!bus) return;
		if (!query.trim()) {
			matchCurrent = matchTotal = 0;
			findState = null;
		}
		bus.dispatch('find', {
			source: null,
			type,
			query,
			caseSensitive,
			entireWord,
			highlightAll: true,
			findPrevious: previous,
			matchDiacritics: false
		});
	}
	const findMessage = $derived.by(() => {
		if (!query.trim() || findState === null) return '';
		if (findState === 1) return 'No matches';
		if (findState === 3 && !matchTotal) return 'Searching…';
		if (matchTotal) return `${matchCurrent || 1} of ${matchTotal}`;
		return '';
	});

	// ---------- sidebar ----------
	function toggleSide() {
		sideOpen = !sideOpen;
	}
	async function openOutline(node: OutlineNode) {
		if (node.url) {
			window.open(node.url, '_blank', 'noopener,noreferrer');
			return;
		}
		if (node.dest && links) await links.goToDestination(node.dest as string);
		if (narrow()) sideOpen = false;
	}
	function toggleNode(node: OutlineNode) {
		const next = new Set(openNodes);
		if (next.has(node)) next.delete(node);
		else next.add(node);
		openNodes = next;
	}
	function pickPage(n: number) {
		goTo(n);
		if (narrow()) sideOpen = false;
	}

	/** Draws a page thumbnail once it scrolls into view. */
	function thumbnail(canvas: HTMLCanvasElement, n: number) {
		let done = false;
		const io = new IntersectionObserver(
			async (seen) => {
				if (done || !seen.some((s) => s.isIntersecting) || !doc) return;
				done = true;
				io.disconnect();
				try {
					const page = await doc.getPage(n);
					const base = page.getViewport({ scale: 1 });
					const scale = (120 / base.width) * Math.min(2, window.devicePixelRatio || 1);
					const vp = page.getViewport({ scale });
					canvas.width = Math.floor(vp.width);
					canvas.height = Math.floor(vp.height);
					await page.render({ canvas, viewport: vp }).promise;
					canvas.classList.add('drawn');
				} catch {
					/* the document was closed */
				}
			},
			{ rootMargin: '300px 0px' }
		);
		io.observe(canvas);
		return { destroy: () => io.disconnect() };
	}

	function toggleFullscreen() {
		if (document.fullscreenElement) document.exitFullscreen();
		else if (shell.requestFullscreen) shell.requestFullscreen().catch(() => (fullscreen = !fullscreen));
		else fullscreen = !fullscreen;
	}
</script>

{#snippet outlineList(nodes: OutlineNode[], depth: number)}
	<ul class="outline" class:nested={depth > 0}>
		{#each nodes as node, i (i)}
			<li>
				<div class="outline-row" style="--depth:{depth}">
					{#if node.items?.length}
						<button class="twisty" aria-expanded={openNodes.has(node)} aria-label="{openNodes.has(node) ? 'Collapse' : 'Expand'} {node.title}" onclick={() => toggleNode(node)}>
							<Icon name={openNodes.has(node) ? 'chevron-down' : 'chevron-right'} size="sm" />
						</button>
					{:else}
						<span class="twisty-space"></span>
					{/if}
					<button class="outline-link" onclick={() => openOutline(node)}>{node.title || 'Untitled section'}</button>
				</div>
				{#if node.items?.length && openNodes.has(node)}{@render outlineList(node.items, depth + 1)}{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="reader" class:fullscreen class:side-open={sideOpen} class:view-open={viewOpen} bind:this={shell}>
	<div class="reader-bar">
		<nav class="crumbs" aria-label="Breadcrumb">
			<a href={backHref}><span class="back"><Icon name="arrow-left" size="nav" /></span>Rules</a>
			<span aria-hidden="true">/</span>
			<h1 {title}>{title}</h1>
			{#if gmOnly}<span class="chip gm">GM only</span>{/if}
		</nav>

		<div class="tools" role="toolbar" aria-label="Reader tools">
			<button class="tool contents" class:on={sideOpen} aria-pressed={sideOpen} onclick={toggleSide} title="Contents and pages" disabled={status !== 'ready'}>
				<Icon name="panel-left" size="md" /><span class="tool-label">Contents</span>
			</button>

			<span class="group pager">
				<button class="tool icon" onclick={() => turn(-1)} disabled={status !== 'ready' || pageNumber <= 1} title="Previous page (P)" aria-label="Previous page">
					<Icon name="chevron-up" size="md" />
				</button>
				<label class="page-box">
					<span class="visually-hidden">Page</span>
					<input
						type="text"
						inputmode="numeric"
						bind:value={pageInput}
						onchange={commitPageInput}
						onkeydown={(e) => e.key === 'Enter' && commitPageInput()}
						onfocus={(e) => e.currentTarget.select()}
						disabled={status !== 'ready'}
						size="4"
					/>
					<span class="of">of {pagesCount || '…'}</span>
				</label>
				<button class="tool icon" onclick={() => turn(1)} disabled={status !== 'ready' || pageNumber >= pagesCount} title="Next page (N)" aria-label="Next page">
					<Icon name="chevron-down" size="md" />
				</button>
			</span>

			<span class="group zoom">
				<button class="tool icon" onclick={() => zoom(-1)} disabled={status !== 'ready'} title="Zoom out (Ctrl −)" aria-label="Zoom out"><Icon name="zoom-out" size="md" /></button>
				<label class="visually-hidden" for="reader-zoom">Zoom</label>
				<select id="reader-zoom" class="zoom-select" value={isPreset ? scaleValue : 'custom'} onchange={(e) => setScale(e.currentTarget.value)} disabled={status !== 'ready'}>
					{#each PRESETS as p (p.value)}<option value={p.value}>{p.label}</option>{/each}
					{#if !isPreset}<option value="custom" disabled>{scalePercent}%</option>{/if}
				</select>
				<button class="tool icon" onclick={() => zoom(1)} disabled={status !== 'ready'} title="Zoom in (Ctrl +)" aria-label="Zoom in"><Icon name="zoom-in" size="md" /></button>
			</span>

			<span class="group layout" class:no-room={!roomForSpread}>
				<label for="reader-layout">Page layout</label>
				<select
					id="reader-layout"
					class="zoom-select"
					value={layout}
					onchange={(e) => setLayout(e.currentTarget.value as PageLayout)}
					disabled={status !== 'ready'}
					data-tip={roomForSpread || layout === 'single' ? undefined : 'One page at a time until the reader is wider'}
				>
					{#each PAGE_LAYOUTS as l (l.value)}<option value={l.value}>{l.label}</option>{/each}
				</select>
			</span>

			<button class="tool search" class:on={searchOpen} aria-pressed={searchOpen} onclick={() => (searchOpen ? closeSearch() : openSearch())} disabled={status !== 'ready'} title="Search (Ctrl F)">
				<Icon name="search" size="md" /><span class="tool-label">Search</span>
			</button>
			<a class="tool icon-on-phone download" href={fileUrl} download="{title}.pdf" title="Download the PDF"><Icon name="download" size="md" /><span class="tool-label">Download</span></a>
			<button class="tool icon-on-phone expand" onclick={toggleFullscreen} aria-pressed={fullscreen} title={fullscreen ? 'Exit full screen' : 'Full screen'}>
				<Icon name={fullscreen ? 'shrink' : 'expand'} size="md" /><span class="tool-label">{fullscreen ? 'Exit' : 'Full screen'}</span>
			</button>
			<button class="tool view" class:on={viewOpen} aria-expanded={viewOpen} onclick={() => (viewOpen = !viewOpen)}>
				<Icon name="sliders-horizontal" size="md" /><span class="tool-label">View</span>
			</button>
		</div>
	</div>

	{#if searchOpen}
		<div class="find-bar" role="search">
			<label class="visually-hidden" for="reader-find">Search this rulebook</label>
			<span class="find-field">
				<span class="find-icon"><Icon name="search" size="sm" /></span>
				<input
					id="reader-find"
					type="search"
					placeholder="Search this rulebook"
					autocomplete="off"
					bind:this={searchInput}
					bind:value={query}
					oninput={() => find('')}
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							find('again', e.shiftKey);
						} else if (e.key === 'Escape') {
							e.preventDefault();
							closeSearch();
						}
					}}
				/>
			</span>
			<span class="find-count" role="status" aria-live="polite" class:none={findState === 1}>{findMessage}</span>
			<button class="tool icon" onclick={() => find('again', true)} disabled={!query.trim()} title="Previous match (Shift Enter)" aria-label="Previous match"><Icon name="chevron-up" size="sm" /></button>
			<button class="tool icon" onclick={() => find('again')} disabled={!query.trim()} title="Next match (Enter)" aria-label="Next match"><Icon name="chevron-down" size="sm" /></button>
			<label class="find-opt"><input type="checkbox" bind:checked={caseSensitive} onchange={() => find('casesensitivitychange')} /> Match case</label>
			<label class="find-opt"><input type="checkbox" bind:checked={entireWord} onchange={() => find('entirewordchange')} /> Whole words</label>
			<button class="tool icon" onclick={closeSearch} title="Close search (Esc)" aria-label="Close search"><Icon name="x" size="sm" /></button>
		</div>
	{/if}

	<div class="reader-body">
		{#if sideOpen && doc}
			<aside class="side" aria-label="Contents and pages">
				<div class="side-tabs" role="tablist">
					<button role="tab" aria-selected={sideTab === 'outline'} class:on={sideTab === 'outline'} onclick={() => (sideTab = 'outline')} disabled={!outline.length}>
						<Icon name="list-tree" size="sm" /> Contents
					</button>
					<button role="tab" aria-selected={sideTab === 'pages'} class:on={sideTab === 'pages'} onclick={() => (sideTab = 'pages')}>
						<Icon name="layout-grid" size="sm" /> Pages
					</button>
					<button class="side-close" onclick={() => (sideOpen = false)} aria-label="Close contents"><Icon name="x" size="sm" /></button>
				</div>
				<div class="side-scroll">
					{#if sideTab === 'outline'}
						{#if outline.length}{@render outlineList(outline, 0)}{:else}<p class="side-empty">This PDF has no table of contents.</p>{/if}
					{:else}
						<ol class="thumbs">
							{#each { length: pagesCount } as _, i (i)}
								<li>
									<button class="thumb" class:current={pageNumber === i + 1} aria-current={pageNumber === i + 1 ? 'page' : undefined} onclick={() => pickPage(i + 1)}>
										<canvas use:thumbnail={i + 1} width="120" height="160" aria-hidden="true"></canvas>
										<span>{i + 1}</span>
									</button>
								</li>
							{/each}
						</ol>
					{/if}
				</div>
			</aside>
		{/if}

		<div class="stage">
			<!-- PDFViewer needs an absolutely positioned scroll container -->
			<div class="pdf-container" bind:this={container} tabindex="-1" aria-label="{title}, page {pageNumber} of {pagesCount}">
				<div class="pdfViewer" bind:this={viewerEl}></div>
			</div>
			{#if status === 'loading'}
				<div class="overlay" role="status">
					<Icon name="book-open" size={32} />
					<p>Opening {title}…</p>
					<div class="bar" aria-hidden="true"><span style="width:{Math.round(progress * 100)}%"></span></div>
				</div>
			{:else if status === 'error'}
				<div class="overlay" role="alert">
					<Icon name="file-text" size={32} />
					<p>{loadError}</p>
					<a class="btn" href={backHref}>Back to the rules library</a>
				</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.reader {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		margin: calc(-1 * var(--main-pad-top, 1rem)) calc(-1 * var(--main-pad-x, 1rem)) -4rem;
		background: var(--paper);
	}
	.reader.fullscreen {
		position: fixed;
		inset: 0;
		z-index: 1000;
		margin: 0;
	}
	:global(.reader:fullscreen) {
		margin: 0 !important;
	}
	.reader-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 0.55rem 0.9rem;
		border-bottom: 1px solid var(--rule);
		background: var(--surface);
		z-index: 3;
	}
	.crumbs {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		flex: 1 1 14rem;
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	.crumbs a {
		color: var(--ink-2);
	}
	.crumbs h1 {
		margin: 0;
		font-size: 1.2rem;
		color: var(--ink);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.group {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}
	.tool {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		min-height: 2.25rem;
		padding: 0.3rem 0.6rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink-2);
		font: inherit;
		font-size: 0.875rem;
		font-weight: 700;
		cursor: pointer;
		text-decoration: none;
	}
	.tool.icon {
		min-width: 2.25rem;
		padding: 0.3rem;
	}
	.tool:hover:not(:disabled) {
		background: var(--surface-2);
	}
	.tool:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.tool.on {
		border-color: var(--accent);
		background: var(--accent-soft, var(--surface-2));
		color: var(--accent);
	}
	.page-box {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.875rem;
		color: var(--ink-3);
		white-space: nowrap;
	}
	.page-box input {
		width: 3.4rem;
		min-height: 2.25rem;
		padding: 0.2rem 0.35rem;
		text-align: center;
		font: inherit;
		font-weight: 700;
		color: var(--ink);
		background: var(--field);
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
	}
	.zoom-select {
		min-height: 2.25rem;
		padding: 0.2rem 0.4rem;
		font: inherit;
		font-size: 0.875rem;
		color: var(--ink);
		background: var(--field);
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		width: auto;
	}

	.layout label {
		font-size: 0.875rem;
		color: var(--ink-3);
		white-space: nowrap;
	}

	.find-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0.9rem;
		border-bottom: 1px solid var(--rule);
		background: var(--surface-2);
		z-index: 2;
		position: relative;
	}
	.find-field {
		position: relative;
		flex: 1 1 14rem;
		min-width: 0;
		display: flex;
	}
	.find-icon {
		position: absolute;
		left: 0.6rem;
		top: 50%;
		transform: translateY(-50%);
		color: var(--ink-3);
		pointer-events: none;
		display: grid;
	}
	.find-bar input[type='search'] {
		flex: 1;
		min-width: 0;
		min-height: 2.25rem;
		padding: 0.3rem 0.6rem 0.3rem 2rem;
		font: inherit;
		color: var(--ink);
		background: var(--field);
		border: 1px solid var(--rule-strong, var(--rule));
		border-radius: var(--radius-sm);
	}
	.find-count {
		min-width: 6.5rem;
		font-size: 0.85rem;
		font-weight: 700;
		color: var(--ink-2);
		font-variant-numeric: tabular-nums;
	}
	.find-count.none {
		color: var(--hidden);
	}
	.find-opt {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.85rem;
		color: var(--ink-2);
		white-space: nowrap;
	}

	.reader-body {
		flex: 1;
		min-height: 0;
		display: flex;
		position: relative;
	}
	.side {
		width: 17rem;
		flex: none;
		display: flex;
		flex-direction: column;
		border-right: 1px solid var(--rule);
		background: var(--surface);
		min-height: 0;
	}
	.side-tabs {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.4rem;
		border-bottom: 1px solid var(--rule);
	}
	.side-tabs [role='tab'] {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.3rem 0.55rem;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--ink-2);
		font: inherit;
		font-size: 0.85rem;
		font-weight: 700;
		cursor: pointer;
	}
	.side-tabs [role='tab'].on {
		background: var(--accent-soft, var(--surface-2));
		color: var(--accent);
	}
	.side-tabs [role='tab']:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.side-close {
		margin-left: auto;
		display: none;
		border: 0;
		background: none;
		color: var(--ink-2);
		padding: 0.35rem;
		cursor: pointer;
	}
	.side-scroll {
		flex: 1;
		overflow-y: auto;
		padding: 0.4rem 0.3rem 1rem;
	}
	.side-empty {
		color: var(--ink-3);
		font-size: 0.875rem;
		padding: 0.5rem;
	}
	.outline {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.outline-row {
		display: flex;
		align-items: flex-start;
		padding-left: calc(var(--depth) * 0.85rem);
	}
	.twisty,
	.twisty-space {
		flex: none;
		width: 1.5rem;
		height: 1.75rem;
	}
	.twisty {
		display: grid;
		place-items: center;
		border: 0;
		background: none;
		color: var(--ink-3);
		cursor: pointer;
		padding: 0;
	}
	.outline-link {
		flex: 1;
		min-width: 0;
		text-align: left;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: 0.875rem;
		line-height: 1.3;
		padding: 0.3rem 0.35rem;
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.outline-link:hover {
		background: var(--surface-2);
	}
	.thumbs {
		list-style: none;
		margin: 0;
		padding: 0.25rem;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
		gap: 0.6rem;
	}
	.thumb {
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		border: 0;
		background: none;
		padding: 0.3rem;
		border-radius: var(--radius-sm);
		cursor: pointer;
		color: var(--ink-3);
		font: inherit;
		font-size: 0.8rem;
		font-weight: 700;
	}
	.thumb canvas {
		width: 100%;
		height: auto;
		background: #fff;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.25);
		aspect-ratio: 3 / 4;
	}
	.thumb canvas:global(.drawn) {
		aspect-ratio: auto;
	}
	.thumb:hover {
		background: var(--surface-2);
	}
	.thumb.current {
		background: var(--accent-soft, var(--surface-2));
		color: var(--accent);
	}
	.thumb.current canvas {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.stage {
		flex: 1;
		min-width: 0;
		position: relative;
		background: color-mix(in srgb, var(--ink) 10%, var(--paper));
	}
	.pdf-container {
		position: absolute;
		inset: 0;
		overflow: auto;
		outline: none;
		touch-action: pan-x pan-y;
	}
	/* PDF.js page chrome, toned for the app */
	.pdf-container :global(.pdfViewer) {
		padding: 0.75rem 0 2rem;
	}
	.pdf-container :global(.pdfViewer .page) {
		margin: 0 auto 0.75rem;
		border: 0;
		box-shadow: 0 2px 10px rgb(0 0 0 / 0.25);
		background-color: #fff;
	}
	/* two pages: PDF.js centers the row; keep a small gutter between the pages */
	.pdf-container :global(.pdfViewer .spread .page) {
		margin: 0 3px 0.75rem;
	}
	.pdf-container :global(.textLayer .highlight) {
		--highlight-bg-color: rgb(255 200 0 / 0.45);
		--highlight-selected-bg-color: rgb(255 120 0 / 0.6);
	}
	.overlay {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.6rem;
		padding: 2rem;
		text-align: center;
		color: var(--ink-2);
		background: var(--paper);
	}
	.overlay p {
		margin: 0;
		max-width: 30rem;
	}
	.bar {
		width: min(18rem, 70%);
		height: 0.35rem;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 0.2s;
	}

	.back,
	.tool.view {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		/* title on top, the page, then Contents, page number and Search within
		   reach of a thumb; zoom, download and full screen behind View */
		.reader {
			flex: 1;
			min-height: 0;
			height: auto;
			margin: 0;
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			grid-template-rows: auto auto auto minmax(0, 1fr) auto;
			grid-template-areas: 'title title view' 'zoom download expand' 'find find find' 'body body body' 'contents pager search';
		}
		.reader.fullscreen {
			height: 100dvh;
			padding-bottom: env(safe-area-inset-bottom);
		}
		.reader-bar,
		.tools {
			display: contents;
		}
		.crumbs {
			grid-area: title;
			gap: 0.75rem;
			padding: env(safe-area-inset-top) 0 0 0.6rem;
			background: var(--sidebar-bg, var(--bar));
		}
		.crumbs a {
			display: inline-flex;
			align-items: center;
			gap: 0.35rem;
			min-height: 3rem;
			color: var(--accent);
			font-size: 1rem;
			font-weight: 600;
			text-decoration: none;
		}
		.crumbs > span[aria-hidden] {
			display: none;
		}
		.back {
			display: grid;
		}
		.crumbs h1 {
			flex: 1;
			font-size: 1.0625rem;
		}
		.tool {
			min-width: 2.75rem;
			min-height: 3.25rem;
			border: 0;
			border-radius: 0;
			background: var(--sidebar-bg, var(--bar));
			color: var(--ink);
		}
		.tool:hover:not(:disabled),
		.tool.on {
			background: var(--surface-2);
		}
		.tool.view {
			grid-area: view;
			display: inline-flex;
			min-height: 3rem;
			padding-inline: 0.9rem;
		}
		.tool.contents {
			grid-area: contents;
			padding-inline: 0.8rem;
		}
		.tool.search {
			grid-area: search;
			padding-inline: 0.8rem;
		}
		.pager {
			grid-area: pager;
			justify-content: center;
			gap: 0;
			min-width: 0;
			background: var(--sidebar-bg, var(--bar));
		}
		.page-box {
			font-size: 0.9375rem;
		}
		.page-box input {
			width: 3.1rem;
			min-height: 2.5rem;
			font-size: 1rem;
		}
		.layout {
			display: none;
		}
		.zoom,
		.tool.download,
		.tool.expand {
			display: none;
		}
		.view-open .zoom,
		.view-open .tool.download,
		.view-open .tool.expand {
			display: inline-flex;
		}
		.zoom {
			grid-area: zoom;
			background: var(--sidebar-bg, var(--bar));
		}
		.zoom-select {
			max-width: 7.5rem;
			min-height: 2.5rem;
		}
		.tool.download {
			grid-area: download;
		}
		.tool.expand {
			grid-area: expand;
			padding-inline: 0.9rem;
		}
		.find-opt {
			display: none;
		}
		.find-bar {
			grid-area: find;
			padding: 0.4rem 0.35rem 0.4rem 0.6rem;
			flex-wrap: nowrap;
			gap: 0.1rem;
		}
		.find-bar .tool {
			min-height: 2.75rem;
			background: none;
		}
		.find-field {
			flex-basis: 0;
		}
		.find-count {
			min-width: 0;
			padding: 0 0.35rem;
			white-space: nowrap;
			font-size: 0.8125rem;
		}
		.reader-body {
			grid-area: body;
			border-block: 1px solid var(--rule);
		}
		.side {
			position: absolute;
			inset: 0;
			z-index: 5;
			width: auto;
			border-right: 0;
		}
		.side-tabs [role='tab'] {
			min-height: 2.75rem;
			padding-inline: 0.9rem;
			font-size: 0.9375rem;
		}
		.side-close {
			display: grid;
			place-items: center;
			width: 2.75rem;
			height: 2.75rem;
		}
		.outline-link {
			min-height: 2.75rem;
			font-size: 1rem;
		}
		.twisty,
		.twisty-space {
			width: 2.5rem;
			height: 2.75rem;
		}
	}
	@media (max-width: 374px) {
		.pager .tool {
			display: none;
		}
	}
	/* room across, not down: everything in one bar at the top */
	@media (min-width: 641px) and (max-width: 860px), (min-width: 560px) and (max-width: 960px) and (max-height: 500px) {
		.reader {
			grid-template-columns: minmax(0, 1fr) auto auto auto auto;
			grid-template-rows: auto auto auto minmax(0, 1fr);
			grid-template-areas: 'title contents pager search view' 'zoom . . download expand' 'find find find find find' 'body body body body body';
		}
		.tool,
		.crumbs a {
			min-height: 3rem;
		}
		.view-open .zoom {
			justify-self: start;
		}
	}
</style>
