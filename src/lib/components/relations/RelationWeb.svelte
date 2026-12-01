<script lang="ts" module>
	export interface WebNode {
		id: string;
		name: string;
		kind: EntryKind;
		image?: Art;
		gmOnly: boolean;
	}
	export type WebSelection = { type: 'node' | 'edge'; id: string } | null;
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { artSvg } from '#lib/art';
	import { escapeXml } from '#lib/art/util';
	import { imagePdf } from '#lib/pdf';
	import { TONE_INFO } from '#lib/relations';
	import { bounds, layoutWeb, type Point } from '#lib/web-layout';
	import type { Art, EntryKind, RelationTone, RelationView } from '#lib/types';

	// The relations web: entries as portraits, relations as lines. Drawn as one
	// SVG with every colour written inline, so the same element can be saved as
	// PNG or PDF without any library.
	let {
		nodes,
		edges,
		selected,
		onSelect,
		showLabels = true,
		title
	}: {
		nodes: WebNode[];
		edges: RelationView[];
		selected: WebSelection;
		onSelect: (s: WebSelection) => void;
		showLabels?: boolean;
		title: string;
	} = $props();

	const R = 24;
	let wrap: HTMLDivElement;
	let svgEl: SVGSVGElement;
	let width = $state(800);
	let height = $state(600);

	// ---------- colours from the campaign theme ----------
	const TOKENS = ['paper', 'surface', 'surface-2', 'ink', 'ink-2', 'ink-3', 'rule', 'rule-strong', 'accent', 'hidden', 'tone-ally', 'tone-neutral', 'tone-rival', 'font-ui'] as const;
	let c = $state<Record<(typeof TOKENS)[number], string>>({
		paper: '#f6f1e7',
		surface: '#fffdf8',
		'surface-2': '#efe8da',
		ink: '#1d1a16',
		'ink-2': '#4a433a',
		'ink-3': '#655d52',
		rule: '#ddd2bf',
		'rule-strong': '#c4b79f',
		accent: '#1f6a85',
		hidden: '#8a3a2a',
		'tone-ally': '#2e7a4c',
		'tone-neutral': '#7d7466',
		'tone-rival': '#b0382a',
		'font-ui': "'Atkinson Hyperlegible', system-ui, sans-serif"
	});
	function readColors() {
		const cs = getComputedStyle(wrap);
		const next = { ...c };
		for (const t of TOKENS) {
			const v = cs.getPropertyValue(`--${t}`).trim();
			if (v) next[t] = v;
		}
		// resolve color-mix() and friends to plain colours, which an exported image needs
		const probe = document.createElement('span');
		wrap.append(probe);
		for (const t of TOKENS) {
			if (t === 'font-ui') continue;
			probe.style.color = next[t];
			next[t] = getComputedStyle(probe).color || next[t];
		}
		probe.remove();
		c = next;
	}

	// ---------- layout ----------
	let pos = $state<Record<string, Point>>({});
	const layoutKey = $derived(nodes.map((n) => n.id).sort().join(',') + '|' + edges.map((e) => `${e.from.id}>${e.to.id}`).sort().join(','));
	let lastKey = '';
	$effect(() => {
		const key = layoutKey;
		if (key === lastKey) return;
		const placed = new Map(Object.entries(pos).filter(([id]) => nodes.some((n) => n.id === id)));
		const fresh = placed.size === 0;
		const next = layoutWeb(
			nodes.map((n) => n.id),
			edges.map((e) => ({ a: e.from.id, b: e.to.id })),
			fresh ? {} : { fixed: placed, iterations: 150 }
		);
		pos = Object.fromEntries(next);
		const first = lastKey === '';
		lastKey = key;
		if (first || fresh) queueMicrotask(fit);
	});

	// ---------- view (pan and zoom) ----------
	let view = $state({ x: 0, y: 0, k: 1 });
	export function fit() {
		const b = bounds(Object.values(pos), R + 40);
		const k = Math.min(1.6, Math.max(0.2, Math.min(width / b.width, height / b.height)));
		view = { k, x: width / 2 - (b.x + b.width / 2) * k, y: height / 2 - (b.y + b.height / 2) * k };
	}
	export function zoom(by: number, cx = width / 2, cy = height / 2) {
		const k = Math.min(3, Math.max(0.15, view.k * by));
		const f = k / view.k;
		view = { k, x: cx - (cx - view.x) * f, y: cy - (cy - view.y) * f };
	}
	/** Bring an entry into view (used after creating one). */
	export function reveal(id: string) {
		const p = pos[id];
		if (p) view = { ...view, x: width / 2 - p.x * view.k, y: height / 2 - p.y * view.k };
	}

	// ---------- geometry ----------
	const nodeById = $derived(new Map(nodes.map((n) => [n.id, n])));
	interface EdgeGeo {
		e: RelationView;
		d: string;
		mx: number;
		my: number;
		text: string;
	}
	const geo = $derived.by(() => {
		// relations between the same two entries fan out as curves
		const pairs = new Map<string, RelationView[]>();
		for (const e of edges) {
			const k = [e.from.id, e.to.id].sort().join('|');
			pairs.set(k, [...(pairs.get(k) ?? []), e]);
		}
		const out: EdgeGeo[] = [];
		for (const list of pairs.values())
			list.forEach((e, i) => {
				const a = pos[e.from.id];
				const b = pos[e.to.id];
				if (!a || !b) return;
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const len = Math.hypot(dx, dy) || 1;
				// same direction for every relation of a pair, whichever end is "from"
				const flip = e.from.id < e.to.id ? 1 : -1;
				const bend = (i - (list.length - 1) / 2) * 46 * flip;
				const cx = (a.x + b.x) / 2 + (-dy / len) * bend;
				const cy = (a.y + b.y) / 2 + (dx / len) * bend;
				// stop short of the portraits so arrowheads stay visible
				const cut = (p: Point, q: { x: number; y: number }) => {
					const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
					return { x: p.x + ((q.x - p.x) / l) * (R + 3), y: p.y + ((q.y - p.y) / l) * (R + 3) };
				};
				const s = cut(a, { x: cx, y: cy });
				const t = cut(b, { x: cx, y: cy });
				const two = e.reverseLabel && e.reverseLabel !== e.label;
				const raw = two ? `${e.label} · ${e.reverseLabel}` : e.label;
				out.push({
					e,
					d: `M${s.x.toFixed(1)},${s.y.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${t.x.toFixed(1)},${t.y.toFixed(1)}`,
					mx: 0.25 * a.x + 0.5 * cx + 0.25 * b.x,
					my: 0.25 * a.y + 0.5 * cy + 0.25 * b.y,
					text: raw.length > 34 ? raw.slice(0, 33) + '…' : raw
				});
			});
		return out;
	});

	const near = $derived.by(() => {
		if (!selected) return null;
		const s = new Set<string>();
		if (selected.type === 'node') {
			s.add(selected.id);
			for (const e of edges) if (e.from.id === selected.id || e.to.id === selected.id) (s.add(e.from.id), s.add(e.to.id));
		} else {
			const e = edges.find((x) => x.id === selected.id);
			if (e) (s.add(e.from.id), s.add(e.to.id));
		}
		return s;
	});
	const edgeLit = (e: RelationView) => !selected || (selected.type === 'edge' ? selected.id === e.id : e.from.id === selected.id || e.to.id === selected.id);

	const stroke = (t: RelationTone) => c[`tone-${t}`];
	const strokeW = (t: RelationTone) => (t === 'ally' ? 3.5 : t === 'rival' ? 2.5 : 2);
	const dash = (t: RelationTone) => (t === 'rival' ? '7 5' : undefined);
	const short = (s: string) => (s.length > 24 ? s.slice(0, 23) + '…' : s);
	const initials = (s: string) =>
		s
			.split(/\s+/)
			.filter((w) => /^\p{L}/u.test(w))
			.slice(0, 2)
			.map((w) => w[0])
			.join('');
	function portrait(n: WebNode): string {
		if (!n.image) return '';
		return artSvg(n.image, '', 'face').replace('<svg ', `<svg x="${-R}" y="${-R}" width="${R * 2}" height="${R * 2}" preserveAspectRatio="xMidYMid slice" `);
	}

	// ---------- pointer: pan, drag entries, pinch ----------
	type Drag = { mode: 'pan' | 'node' | 'edge' | 'bg'; id?: string; x: number; y: number; moved: boolean };
	let drag: Drag | null = null;
	const pointers = new Map<number, { x: number; y: number }>();
	let pinch: { d: number; k: number } | null = null;

	function local(ev: PointerEvent | WheelEvent) {
		const r = svgEl.getBoundingClientRect();
		return { x: ev.clientX - r.left, y: ev.clientY - r.top };
	}
	function down(ev: PointerEvent) {
		if (ev.button !== 0) return;
		pointers.set(ev.pointerId, local(ev));
		if (pointers.size === 2) {
			const [p, q] = [...pointers.values()];
			pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), k: view.k };
			drag = null;
			return;
		}
		const t = (ev.target as Element).closest<SVGElement>('[data-node],[data-edge]');
		const p = local(ev);
		drag = t?.dataset.node
			? { mode: 'node', id: t.dataset.node, x: p.x, y: p.y, moved: false }
			: t?.dataset.edge
				? { mode: 'edge', id: t.dataset.edge, x: p.x, y: p.y, moved: false }
				: { mode: 'bg', x: p.x, y: p.y, moved: false };
		svgEl.setPointerCapture(ev.pointerId);
	}
	function move(ev: PointerEvent) {
		if (!pointers.has(ev.pointerId)) return;
		const p = local(ev);
		pointers.set(ev.pointerId, p);
		if (pinch && pointers.size === 2) {
			const [a, b] = [...pointers.values()];
			const d = Math.hypot(a.x - b.x, a.y - b.y);
			zoom((pinch.k * (d / pinch.d)) / view.k, (a.x + b.x) / 2, (a.y + b.y) / 2);
			return;
		}
		if (!drag) return;
		const dx = p.x - drag.x;
		const dy = p.y - drag.y;
		if (!drag.moved && Math.hypot(dx, dy) < 4) return;
		drag.moved = true;
		drag.x = p.x;
		drag.y = p.y;
		if (drag.mode === 'node' && drag.id && pos[drag.id]) pos[drag.id] = { x: pos[drag.id].x + dx / view.k, y: pos[drag.id].y + dy / view.k };
		else view = { ...view, x: view.x + dx, y: view.y + dy };
	}
	function up(ev: PointerEvent) {
		pointers.delete(ev.pointerId);
		if (pointers.size < 2) pinch = null;
		const d = drag;
		drag = null;
		if (!d || d.moved) return;
		if (d.mode === 'node') onSelect({ type: 'node', id: d.id! });
		else if (d.mode === 'edge') onSelect({ type: 'edge', id: d.id! });
		else onSelect(null);
	}
	function key(ev: KeyboardEvent, s: WebSelection) {
		if (ev.key === 'Enter' || ev.key === ' ') {
			ev.preventDefault();
			onSelect(s);
		}
	}

	onMount(() => {
		readColors();
		const mq = matchMedia('(prefers-color-scheme: dark)');
		const onScheme = () => readColors();
		mq.addEventListener('change', onScheme);
		const onWheel = (ev: WheelEvent) => {
			ev.preventDefault();
			const p = local(ev);
			zoom(Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)), p.x, p.y);
		};
		svgEl.addEventListener('wheel', onWheel, { passive: false });
		return () => {
			mq.removeEventListener('change', onScheme);
			svgEl.removeEventListener('wheel', onWheel);
		};
	});

	// ---------- export ----------

	/** The page's own label font, embedded so the saved image matches the screen. */
	async function fontFaces(): Promise<string> {
		const family = c['font-ui'].split(',')[0].replace(/['"]/g, '').trim();
		const rules: string[] = [];
		for (const sheet of Array.from(document.styleSheets)) {
			let list: CSSRuleList;
			try {
				list = sheet.cssRules;
			} catch {
				continue;
			}
			for (const r of Array.from(list)) {
				if (!(r instanceof CSSFontFaceRule)) continue;
				const st = r.style;
				if (st.getPropertyValue('font-family').replace(/['"]/g, '').trim() !== family) continue;
				const range = st.getPropertyValue('unicode-range');
				if (range && !/U\+0(000)?-/i.test(range) && !/U\+0-/i.test(range)) continue; // latin subset only
				const m = st.getPropertyValue('src').match(/url\(["']?([^"')]+\.woff2)["']?\)/);
				if (!m) continue;
				try {
					const buf = new Uint8Array(await (await fetch(new URL(m[1], sheet.href ?? location.href))).arrayBuffer());
					let bin = '';
					for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
					rules.push(`@font-face{font-family:"${family}";font-weight:${st.getPropertyValue('font-weight') || 400};src:url(data:font/woff2;base64,${btoa(bin)}) format("woff2");}`);
				} catch {
					// offline or blocked: the export falls back to a system font
				}
			}
		}
		return rules.join('');
	}

	/** The whole web (not just what's on screen) as a standalone SVG. */
	async function standalone(withTitle: boolean) {
		const pad = R + 70;
		const b = bounds(Object.values(pos), pad);
		const top = withTitle ? 64 : 0;
		const legend = 44;
		const W = Math.ceil(Math.max(b.width, 520));
		const H = Math.ceil(b.height + top + legend);
		const ox = -b.x + (W - b.width) / 2;
		const oy = -b.y + top;

		const clone = svgEl.cloneNode(true) as SVGSVGElement;
		clone.querySelectorAll('.hit, .sel-ring').forEach((n) => n.remove());
		clone.querySelectorAll('[opacity]').forEach((n) => n.removeAttribute('opacity'));
		clone.querySelectorAll('[tabindex], [role], [aria-label]').forEach((n) => (n.removeAttribute('tabindex'), n.removeAttribute('role'), n.removeAttribute('aria-label')));
		const scene = clone.querySelector('.scene')!;
		scene.setAttribute('transform', `translate(${ox} ${oy})`);
		clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
		clone.setAttribute('width', String(W));
		clone.setAttribute('height', String(H));
		clone.setAttribute('viewBox', `0 0 ${W} ${H}`);
		clone.removeAttribute('class');
		clone.removeAttribute('style');

		const font = escapeXml(c['font-ui']);
		const ns = 'http://www.w3.org/2000/svg';
		const extra = document.createElementNS(ns, 'g');
		const tones = (Object.keys(TONE_INFO) as RelationTone[])
			.map((t, i) => {
				const x = 20 + i * 120;
				return `<line x1="${x}" y1="${H - 22}" x2="${x + 30}" y2="${H - 22}" stroke="${stroke(t)}" stroke-width="${strokeW(t)}" ${dash(t) ? `stroke-dasharray="${dash(t)}"` : ''} stroke-linecap="round"/><text x="${x + 38}" y="${H - 18}" font-size="12" fill="${c['ink-2']}" font-family="${font}">${TONE_INFO[t].label}</text>`;
			})
			.join('');
		const gm = nodes.some((n) => n.gmOnly) || edges.some((e) => e.gmOnly);
		extra.innerHTML =
			(withTitle
				? `<text x="20" y="34" font-size="22" font-weight="700" fill="${c.ink}" font-family="${font}">${escapeXml(title)}</text><text x="20" y="52" font-size="12" fill="${c['ink-3']}" font-family="${font}">Relations web · ${escapeXml(new Date().toLocaleDateString())}</text>`
				: '') +
			`<line x1="0" y1="${H - legend}" x2="${W}" y2="${H - legend}" stroke="${c.rule}"/>` +
			tones +
			(gm ? `<text x="${20 + 3 * 120}" y="${H - 18}" font-size="12" fill="${c.hidden}" font-family="${font}">Dashed ring or faint line: GM only</text>` : '');
		const bg = document.createElementNS(ns, 'rect');
		bg.setAttribute('width', String(W));
		bg.setAttribute('height', String(H));
		bg.setAttribute('fill', c.paper);
		const style = document.createElementNS(ns, 'style');
		style.textContent = await fontFaces();
		clone.prepend(style, bg);
		clone.append(extra);
		return { svg: new XMLSerializer().serializeToString(clone), W, H };
	}

	async function toCanvas(withTitle: boolean, scale: number) {
		const { svg, W, H } = await standalone(withTitle);
		const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
		try {
			const img = new Image();
			img.src = url;
			await img.decode();
			const s = Math.min(scale, 8000 / Math.max(W, H));
			const canvas = document.createElement('canvas');
			canvas.width = Math.round(W * s);
			canvas.height = Math.round(H * s);
			const ctx = canvas.getContext('2d')!;
			ctx.fillStyle = c.paper;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
			return canvas;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	function save(blob: Blob, name: string) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = name;
		document.body.append(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
	}

	const fileBase = $derived(
		title
			.toLocaleLowerCase()
			.normalize('NFD')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '') + '-relations'
	);

	export async function exportPng() {
		const canvas = await toCanvas(true, 2);
		const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
		if (!blob) throw new Error('png');
		save(blob, `${fileBase}.png`);
	}

	export async function exportPdf() {
		const canvas = await toCanvas(false, 2);
		const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
		if (!blob) throw new Error('pdf');
		const jpeg = new Uint8Array(await blob.arrayBuffer());
		const pdf = imagePdf(jpeg, canvas.width, canvas.height, title, `Relations web, saved ${new Date().toLocaleDateString()}`);
		save(new Blob([pdf.buffer as ArrayBuffer], { type: 'application/pdf' }), `${fileBase}.pdf`);
	}
</script>

<div class="web" bind:this={wrap} bind:clientWidth={width} bind:clientHeight={height}>
	<svg
		bind:this={svgEl}
		class="canvas"
		{width}
		{height}
		viewBox="0 0 {width} {height}"
		role="group"
		aria-label="Relations web. Use Tab to move between entries and relations, Enter to open one."
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
	>
		<defs>
			<clipPath id="web-round"><circle r={R} /></clipPath>
			{#each Object.keys(TONE_INFO) as t (t)}
				<marker id="web-arrow-{t}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
					<path d="M0,1 L9,5 L0,9 z" fill={stroke(t as RelationTone)} />
				</marker>
			{/each}
		</defs>
		<g class="scene" transform="translate({view.x} {view.y}) scale({view.k})">
			<g class="edges">
				{#each geo as g (g.e.id)}
					{@const lit = edgeLit(g.e)}
					{@const isSel = selected?.type === 'edge' && selected.id === g.e.id}
					<g opacity={lit ? undefined : 0.18}>
						{#if isSel}<path class="sel-ring" d={g.d} fill="none" stroke={c.accent} stroke-opacity="0.35" stroke-width="12" stroke-linecap="round" />{/if}
						<path
							d={g.d}
							fill="none"
							stroke={stroke(g.e.tone)}
							stroke-width={strokeW(g.e.tone)}
							stroke-dasharray={dash(g.e.tone)}
							stroke-opacity={g.e.playersSee ? 1 : 0.55}
							stroke-linecap="round"
							marker-end="url(#web-arrow-{g.e.tone})"
							marker-start={g.e.reverseLabel ? `url(#web-arrow-${g.e.tone})` : undefined}
						/>
						<path
							class="hit"
							data-edge={g.e.id}
							d={g.d}
							fill="none"
							stroke="transparent"
							stroke-width="16"
							tabindex="0"
							role="button"
							aria-label="{g.e.from.name} {g.e.label} {g.e.to.name}{g.e.reverseLabel ? `; ${g.e.to.name} ${g.e.reverseLabel} ${g.e.from.name}` : ''}{g.e.gmOnly ? ' (GM only)' : ''}"
							onkeydown={(ev) => key(ev, { type: 'edge', id: g.e.id })}
						/>
						{#if showLabels || isSel}
							<text
								x={g.mx}
								y={g.my}
								dy="0.35em"
								text-anchor="middle"
								font-size="12"
								font-style="italic"
								font-family={c['font-ui']}
								fill={c['ink-2']}
								stroke={c.paper}
								stroke-width="4"
								stroke-linejoin="round"
								paint-order="stroke"
								pointer-events="none">{g.text}</text
							>
						{/if}
					</g>
				{/each}
			</g>
			<g class="nodes">
				{#each nodes as n (n.id)}
					{@const p = pos[n.id]}
					{#if p}
						{@const isSel = selected?.type === 'node' && selected.id === n.id}
						<g
							class="node"
							data-node={n.id}
							transform="translate({p.x} {p.y})"
							opacity={!near || near.has(n.id) ? undefined : 0.25}
							style="outline: none"
							tabindex="0"
							role="button"
							aria-label="{n.name}{n.gmOnly ? ' (GM only)' : ''}"
							aria-pressed={isSel}
							onkeydown={(ev) => key(ev, { type: 'node', id: n.id })}
						>
							{#if isSel}<circle class="sel-ring" r={R + 7} fill="none" stroke={c.accent} stroke-width="3" />{/if}
							<circle r={R + 1.5} fill={c.surface} stroke={n.gmOnly ? c.hidden : c['rule-strong']} stroke-width={n.gmOnly ? 2.5 : 1.5} stroke-dasharray={n.gmOnly ? '4 3' : undefined} />
							{#if n.image}
								<g clip-path="url(#web-round)">{@html portrait(n)}</g>
							{:else}
								<circle r={R - 1} fill={c['surface-2']} />
								<text text-anchor="middle" dy="0.35em" font-size="15" font-weight="700" fill={c['ink-3']} font-family={c['font-ui']}>{initials(n.name)}</text>
							{/if}
							<text
								y={R + 16}
								text-anchor="middle"
								font-size="13.5"
								font-weight="700"
								font-family={c['font-ui']}
								fill={n.gmOnly ? c.hidden : c.ink}
								stroke={c.paper}
								stroke-width="4"
								stroke-linejoin="round"
								paint-order="stroke">{short(n.name)}</text
							>
						</g>
					{/if}
				{/each}
			</g>
		</g>
	</svg>
</div>

<style>
	.web {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}
	.canvas {
		display: block;
		touch-action: none;
		cursor: grab;
		user-select: none;
	}
	.canvas:active {
		cursor: grabbing;
	}
	.node {
		cursor: pointer;
	}
	.hit {
		cursor: pointer;
	}
	.node:focus-visible,
	.hit:focus-visible {
		outline: none;
	}
	.node:focus-visible > circle:nth-of-type(1),
	.node:focus-visible > .sel-ring + circle {
		stroke: var(--focus);
		stroke-width: 3;
	}
	.hit:focus-visible {
		stroke: var(--focus);
		stroke-opacity: 0.5;
	}
</style>
