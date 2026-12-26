<script lang="ts">
	import 'leaflet/dist/leaflet.css';
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { onDestroy, onMount, tick } from 'svelte';
	import type * as Leaflet from 'leaflet';
	import type { PickEntry } from '#lib/components/builder/EntrySelect.svelte';
	import { formatCoord, formatDistance, fromLatLng, gridTile, pathPixels, toLatLng } from '#lib/map/geometry';
	import Icon from '#lib/components/Icon.svelte';
	import { phone } from '#lib/mobile/viewport';
	import { iconSvg, markerIconSvg } from '#lib/map/icons';
	import type { MapView, MarkerCategoryView, MarkerView } from '#lib/map/types';
	import MarkerEditor, { type MarkerDraft } from './MarkerEditor.svelte';

	// The interactive map: Leaflet on the map image (no tiles or services from
	// the internet), with markers, search, filters, legend, layers, grid,
	// measuring, coordinates, a minimap and full screen. Map managers also get
	// marker placement, dragging and the marker editor. Everything shown here
	// was already filtered for the viewer on the server.
	let {
		map,
		markers,
		categories,
		canManage,
		entries,
		base,
		focus = null
	}: {
		map: MapView;
		markers: MarkerView[];
		categories: MarkerCategoryView[];
		canManage: boolean;
		entries: PickEntry[];
		base: string;
		/** marker id to open on load (?marker=) */
		focus?: string | null;
	} = $props();

	const W = $derived(map.width || 1000);
	const H = $derived(map.height || 1000);

	let shell = $state<HTMLDivElement>();
	let host = $state<HTMLDivElement>();
	let L: typeof Leaflet | null = null;
	let lmap: Leaflet.Map | null = null;
	let markerLayer: Leaflet.LayerGroup | null = null;
	let gridLayer: Leaflet.SVGOverlay | null = null;
	let imageLayer: Leaflet.ImageOverlay | null = null;
	let measureLayer: Leaflet.LayerGroup | null = null;
	let ready = $state(false);

	// ---- viewer state ----
	type Panel = 'layers' | 'marker' | 'edit' | null;
	let panel = $state<Panel>(null);
	let selectedId = $state<string | null>(null);
	const selected = $derived(markers.find((m) => m.id === selectedId) ?? null);
	let draft = $state<MarkerDraft | null>(null);
	let editMode = $state(false);
	let placing = $state(false);
	let measuring = $state(false);
	let measurePts = $state<{ x: number; y: number }[]>([]);
	let fullscreen = $state(false);
	let showMinimap = $state(true);
	let showLabels = $state(false);
	let showImage = $state(true);
	let imageOpacity = $state(100);
	// svelte-ignore state_referenced_locally
	let gridOn = $state(map.grid.type !== 'none' && map.grid.visible);
	// svelte-ignore state_referenced_locally
	let gridType = $state<'square' | 'hex'>(map.grid.type === 'square' ? 'square' : 'hex');
	// svelte-ignore state_referenced_locally
	let gridSize = $state(Math.round(map.grid.size * 1000) / 10);
	// svelte-ignore state_referenced_locally
	let gridOpacity = $state(Math.round(map.grid.opacity * 100));
	let markerScale = $state(100);
	let hiddenCats = $state<string[]>([]);
	let tagFilter = $state<string | null>(null);
	let showGmMarkers = $state(true);
	let query = $state('');
	let searchOpen = $state(false);
	let coord = $state<string | null>(null);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let view = $state<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

	const catOf = (m: MarkerView) => m.categoryId ?? '_none';
	const allTags = $derived([...new Set(markers.flatMap((m) => m.tags))].sort());
	const shown = $derived(
		markers.filter((m) => !hiddenCats.includes(catOf(m)) && (!tagFilter || m.tags.includes(tagFilter)) && (showGmMarkers || !m.gmOnly))
	);
	const legend = $derived([
		...categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color, count: markers.filter((m) => m.categoryId === c.id).length })),
		...(markers.some((m) => !m.categoryId) ? [{ id: '_none', name: 'Uncategorised', icon: 'pin', color: '#655d52', count: markers.filter((m) => !m.categoryId).length }] : [])
	]);
	const results = $derived.by(() => {
		const q = query.trim().toLocaleLowerCase();
		if (!q) return [];
		const catName = new Map(categories.map((c) => [c.id, c.name.toLocaleLowerCase()]));
		return markers
			.filter((m) =>
				[m.label, m.description, m.entry?.name ?? '', catName.get(m.categoryId ?? '') ?? '', ...m.tags, ...m.properties.map((p) => `${p.name} ${p.value}`)].some((s) =>
					s.toLocaleLowerCase().includes(q)
				)
			)
			.slice(0, 12);
	});
	const measured = $derived(formatDistance(pathPixels(measurePts.map((p) => ({ x: p.x * W, y: p.y * H }))), W, map.scale));

	// ---- server calls ----
	async function post(action: string, fields: Record<string, string>): Promise<Record<string, unknown> | null> {
		const body = new FormData();
		for (const [k, v] of Object.entries(fields)) body.set(k, v);
		const res = await fetch(`?/${action}`, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
		const result = deserialize(await res.text());
		if (result.type === 'success') return (result.data as Record<string, unknown>) ?? {};
		error = result.type === 'failure' ? String(result.data?.error ?? 'That didn’t work.') : 'That didn’t work. Try again.';
		return null;
	}

	async function saveDraft(d: MarkerDraft) {
		busy = true;
		error = null;
		const r = await post('saveMarker', {
			id: d.id ?? '',
			marker: JSON.stringify({
				x: d.x,
				y: d.y,
				name: d.name,
				description: d.description,
				icon: d.icon,
				color: d.color,
				image: d.image,
				entryId: d.entryId,
				categoryId: d.categoryId,
				tags: d.tags,
				properties: d.properties,
				visibility: d.gmOnly ? 'gm' : 'members'
			})
		});
		busy = false;
		if (!r) return;
		await invalidateAll();
		draft = null;
		selectedId = String(r.saved);
		panel = 'marker';
		notice = 'Marker saved.';
	}

	async function removeMarker(id: string) {
		busy = true;
		const r = await post('deleteMarker', { id });
		busy = false;
		if (!r) return;
		await invalidateAll();
		draft = null;
		selectedId = null;
		panel = null;
		notice = 'Marker deleted.';
	}

	function editMarker(m: MarkerView) {
		error = null;
		draft = {
			id: m.id,
			x: m.x,
			y: m.y,
			name: m.name,
			description: m.description,
			icon: m.ownIcon,
			color: m.ownColor,
			image: m.image,
			imageUrl: m.imageUrl,
			entryId: m.entry?.id ?? null,
			categoryId: m.categoryId,
			tags: [...m.tags],
			properties: m.properties.map((p) => ({ ...p })),
			gmOnly: m.gmOnly
		};
		selectedId = m.id;
		panel = 'edit';
	}

	function newDraftAt(x: number, y: number) {
		error = null;
		draft = { id: null, x, y, name: '', description: '', icon: null, color: null, image: null, imageUrl: null, entryId: null, categoryId: categories[0]?.id ?? null, tags: [], properties: [], gmOnly: false };
		selectedId = null;
		panel = 'edit';
		placing = false;
	}

	// ---- Leaflet ----
	onMount(() => {
		let cancelled = false;
		(async () => {
			const mod = await import('leaflet');
			if (cancelled || !host) return;
			L = mod.default ?? (mod as unknown as typeof Leaflet);
			const bounds = L.latLngBounds([-H, 0], [0, W]);
			lmap = L.map(host, {
				crs: L.CRS.Simple,
				zoomControl: false,
				attributionControl: false,
				zoomSnap: 0.25,
				zoomDelta: 0.5,
				wheelPxPerZoomLevel: 100,
				minZoom: -20,
				maxZoom: 20,
				doubleClickZoom: true,
				keyboard: true
			});
			if (map.imageUrl) imageLayer = L.imageOverlay(map.imageUrl, bounds, { alt: `${map.name} map image`, interactive: false }).addTo(lmap);
			lmap.fitBounds(bounds);
			const fit = lmap.getZoom();
			lmap.setMinZoom(fit + map.bounds.minZoom);
			lmap.setMaxZoom(fit + map.bounds.maxZoom);
			lmap.setMaxBounds(bounds.pad(map.bounds.padding));
			lmap.options.maxBoundsViscosity = 0.85;
			markerLayer = L.layerGroup().addTo(lmap);
			measureLayer = L.layerGroup().addTo(lmap);
			lmap.on('mousemove', (e: Leaflet.LeafletMouseEvent) => {
				const p = fromLatLng(e.latlng.lat, e.latlng.lng, W, H);
				coord = p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 ? null : formatCoord(p.x, p.y, W, H, map.scale);
			});
			lmap.on('mouseout', () => (coord = null));
			lmap.on('click', onMapClick);
			lmap.on('moveend zoomend resize', updateView);
			updateView();
			ready = true;
			// on a phone the map itself needs the room; one tap brings it back
			if (phone.current) showMinimap = false;
			if (focus) {
				const m = markers.find((x) => x.id === focus);
				if (m) flyTo(m);
			}
		})();
		const onFs = () => {
			fullscreen = document.fullscreenElement === shell;
			tick().then(() => lmap?.invalidateSize());
		};
		document.addEventListener('fullscreenchange', onFs);
		return () => {
			cancelled = true;
			document.removeEventListener('fullscreenchange', onFs);
		};
	});

	onDestroy(() => {
		lmap?.remove();
		lmap = null;
	});

	function onMapClick(e: Leaflet.LeafletMouseEvent) {
		const p = fromLatLng(e.latlng.lat, e.latlng.lng, W, H);
		if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return;
		if (measuring) {
			measurePts = [...measurePts, p];
			return;
		}
		if (placing && canManage) {
			newDraftAt(p.x, p.y);
			return;
		}
		if (panel === 'marker') {
			panel = null;
			selectedId = null;
		}
	}

	function updateView() {
		if (!lmap) return;
		const b = lmap.getBounds();
		const a = fromLatLng(b.getNorth(), b.getWest(), W, H);
		const z = fromLatLng(b.getSouth(), b.getEast(), W, H);
		view = { x0: a.x, y0: a.y, x1: z.x, y1: z.y };
	}

	function flyTo(m: { x: number; y: number; id?: string }) {
		if (!lmap) return;
		lmap.flyTo(toLatLng(m.x, m.y, W, H), Math.max(lmap.getZoom(), lmap.getMinZoom() + (lmap.getMaxZoom() - lmap.getMinZoom()) * 0.55), { duration: 0.6 });
		if (m.id) {
			selectedId = m.id;
			panel = 'marker';
		}
	}

	/** On a phone the panel lies over the map: move the marker out from under it. */
	function clearOfPanel(m: { x: number; y: number }) {
		const over = shell?.querySelector('.map-panel')?.getBoundingClientRect();
		const box = host?.getBoundingClientRect();
		if (!lmap || !over || !box) return;
		const beside = over.left > box.left + 40;
		lmap.panInside(toLatLng(m.x, m.y, W, H), {
			paddingTopLeft: [70, 60],
			paddingBottomRight: beside ? [box.right - over.left + 30, 30] : [30, box.bottom - over.top + 20]
		});
	}

	// markers: rebuilt when the list, filters, labels or edit mode change
	$effect(() => {
		const list = shown;
		const labels = showLabels;
		const drag = editMode && canManage;
		const sel = selectedId;
		const d = draft;
		if (!ready || !L || !markerLayer) return;
		markerLayer.clearLayers();
		for (const m of list) {
			const pos = d && d.id === m.id ? toLatLng(d.x, d.y, W, H) : toLatLng(m.x, m.y, W, H);
			const marker = L.marker(pos, {
				icon: L.divIcon({
					className: `ledger-pin${m.gmOnly ? ' gm' : ''}${sel === m.id ? ' selected' : ''}`,
					html: `<span class="pin-inner">${markerIconSvg(m.icon, m.color)}</span>`,
					iconSize: [32, 42],
					iconAnchor: [16, 42]
				}),
				title: m.label + (m.gmOnly ? ' (GM only)' : ''),
				alt: m.label,
				keyboard: true,
				draggable: drag,
				riseOnHover: true
			});
			if (labels) marker.bindTooltip(m.label, { permanent: true, direction: 'bottom', offset: [0, 2], className: 'ledger-pin-label' });
			marker.on('click', () => {
				if (measuring) return;
				if (drag) editMarker(m);
				else {
					selectedId = m.id;
					panel = 'marker';
					if (phone.current) tick().then(() => clearOfPanel(m));
				}
			});
			marker.on('dragend', async () => {
				const ll = marker.getLatLng();
				const p = fromLatLng(ll.lat, ll.lng, W, H);
				const x = Math.min(1, Math.max(0, p.x));
				const y = Math.min(1, Math.max(0, p.y));
				if (draft && draft.id === m.id) {
					draft.x = x;
					draft.y = y;
				}
				if (await post('moveMarker', { id: m.id, x: String(x), y: String(y) })) await invalidateAll();
			});
			markerLayer.addLayer(marker);
		}
		// the marker being placed
		if (d && !d.id) {
			const ghost = L.marker(toLatLng(d.x, d.y, W, H), {
				icon: L.divIcon({ className: 'ledger-pin draft', html: `<span class="pin-inner">${markerIconSvg(d.icon ?? categories.find((c) => c.id === d.categoryId)?.icon ?? 'pin', d.color ?? categories.find((c) => c.id === d.categoryId)?.color ?? '#2c6623')}</span>`, iconSize: [32, 42], iconAnchor: [16, 42] }),
				draggable: true,
				title: 'New marker'
			});
			ghost.on('dragend', () => {
				const ll = ghost.getLatLng();
				const p = fromLatLng(ll.lat, ll.lng, W, H);
				if (draft) {
					draft.x = Math.min(1, Math.max(0, p.x));
					draft.y = Math.min(1, Math.max(0, p.y));
				}
			});
			markerLayer.addLayer(ghost);
		}
	});

	// grid overlay
	$effect(() => {
		const on = gridOn;
		const type = gridType;
		const size = gridSize;
		const opacity = gridOpacity;
		if (!ready || !L || !lmap) return;
		gridLayer?.remove();
		gridLayer = null;
		if (!on) return;
		const cell = Math.max(4, (size / 100) * W);
		const t = gridTile(type, map.grid.orientation, cell);
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
		const stroke = Math.max(1, Math.max(W, H) / 1400);
		svg.innerHTML = `<defs><pattern id="grid-${map.id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse"><path d="${t.d}" fill="none" stroke="${map.grid.color}" stroke-width="${stroke}"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#grid-${map.id})"/>`;
		gridLayer = L.svgOverlay(svg, L.latLngBounds([-H, 0], [0, W]), { opacity: opacity / 100, interactive: false }).addTo(lmap);
	});

	// base image visibility and opacity
	$effect(() => {
		const on = showImage;
		const o = imageOpacity;
		if (!ready || !imageLayer) return;
		imageLayer.setOpacity(on ? o / 100 : 0);
	});

	// measuring line
	$effect(() => {
		const pts = measurePts;
		if (!ready || !L || !measureLayer) return;
		measureLayer.clearLayers();
		if (!pts.length) return;
		const lls = pts.map((p) => toLatLng(p.x, p.y, W, H));
		L.polyline(lls, { color: '#1d1a16', weight: 3, dashArray: '6 6', interactive: false }).addTo(measureLayer);
		L.polyline(lls, { color: '#fff', weight: 1, interactive: false }).addTo(measureLayer);
		for (const ll of lls) L.circleMarker(ll, { radius: 4, color: '#1d1a16', fillColor: '#fff', fillOpacity: 1, weight: 2, interactive: false }).addTo(measureLayer);
	});

	// the map container changes size when the side panel opens or closes
	$effect(() => {
		void panel;
		if (ready) tick().then(() => lmap?.invalidateSize());
	});

	// ---- controls ----
	function toggleFullscreen() {
		if (!shell) return;
		if (document.fullscreenElement) document.exitFullscreen();
		else if (shell.requestFullscreen) shell.requestFullscreen().catch(() => (fullscreen = !fullscreen));
		else fullscreen = !fullscreen;
		tick().then(() => lmap?.invalidateSize());
	}

	function toggleMeasure() {
		measuring = !measuring;
		placing = false;
		if (!measuring) measurePts = [];
	}

	function startPlacing() {
		placing = !placing;
		measuring = false;
		measurePts = [];
		if (placing) editMode = true;
	}

	function minimapClick(e: MouseEvent) {
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const x = (e.clientX - r.left) / r.width;
		const y = (e.clientY - r.top) / r.height;
		lmap?.panTo(toLatLng(x, y, W, H));
	}

	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		if (measuring) toggleMeasure();
		else if (placing) placing = false;
		else if (panel === 'edit') {
			draft = null;
			panel = selectedId ? 'marker' : null;
		} else if (panel) panel = null;
	}

	$effect(() => {
		if (!notice) return;
		const t = setTimeout(() => (notice = null), 2500);
		return () => clearTimeout(t);
	});
</script>

<svelte:window onkeydown={onKey} />

<div class="map-shell" class:fullscreen bind:this={shell} class:has-panel={panel !== null}>
	<div class="map-bar">
		<nav class="crumbs" aria-label="Breadcrumb">
			<a href="{base}/maps"><span class="back"><Icon name="arrow-left" size="nav" /></span>Maps</a>
			{#each map.folderPath as f (f.id)}<span aria-hidden="true">/</span><span class="crumb-folder">{f.name}</span>{/each}
			<span aria-hidden="true">/</span>
			<h1>{map.name}</h1>
			{#if map.gmOnly}<span class="chip gm">GM only</span>{/if}
			{#if map.archived}<span class="chip gm">Archived</span>{/if}
		</nav>

		<div class="search" role="search">
			<label class="visually-hidden" for="map-search">Search this map</label>
			<span class="search-icon">{@html iconSvg('search', 16)}</span>
			<input
				id="map-search"
				type="search"
				placeholder="Search markers"
				autocomplete="off"
				bind:value={query}
				onfocus={() => (searchOpen = true)}
				onblur={() => setTimeout(() => (searchOpen = false), 150)}
				onkeydown={(e) => {
					if (e.key === 'Enter' && results[0]) {
						flyTo(results[0]);
						searchOpen = false;
					}
				}}
				aria-controls="map-search-results"
			/>
			{#if searchOpen && query.trim()}
				<ul class="results panel" id="map-search-results">
					{#each results as r (r.id)}
						<li>
							<button type="button" onclick={() => ((searchOpen = false), flyTo(r))}>
								<span class="dot" style="background:{r.color}">{@html iconSvg(r.icon, 12, 2.4)}</span>
								<span>{r.label}</span>
								{#if r.gmOnly}<span class="chip gm">GM</span>{/if}
							</button>
						</li>
					{:else}
						<li class="none">No markers match.</li>
					{/each}
				</ul>
			{/if}
		</div>

		<div class="tools" role="toolbar" aria-label="Map tools">
			<button class="tool" class:on={panel === 'layers'} aria-pressed={panel === 'layers'} onclick={() => (panel = panel === 'layers' ? null : 'layers')} title="Layers, legend and filters">
				{@html iconSvg('layers', 18)}<span class="tool-label">Layers</span>
			</button>
			<button class="tool" class:on={gridOn} aria-pressed={gridOn} onclick={() => (gridOn = !gridOn)} title="Grid overlay">
				{@html iconSvg(gridType === 'hex' ? 'hex' : 'grid', 18)}<span class="tool-label">Grid</span>
			</button>
			<button class="tool" class:on={measuring} aria-pressed={measuring} onclick={toggleMeasure} title="Measure distance">
				{@html iconSvg('ruler', 18)}<span class="tool-label">Measure</span>
			</button>
			<button class="tool" onclick={toggleFullscreen} title={fullscreen ? 'Exit full screen' : 'Full screen'} aria-pressed={fullscreen}>
				{@html iconSvg(fullscreen ? 'shrink' : 'expand', 18)}<span class="tool-label">{fullscreen ? 'Exit' : 'Full screen'}</span>
			</button>
			{#if canManage}
				<span class="sep" aria-hidden="true"></span>
				<button class="tool accent" class:on={placing} aria-pressed={placing} onclick={startPlacing} title="Add a marker: then click the map">
					{@html iconSvg('plus', 18)}<span class="tool-label">Add marker</span>
				</button>
				<button class="tool" class:on={editMode} aria-pressed={editMode} onclick={() => ((editMode = !editMode), (placing = false))} title="Edit markers: click to edit, drag to move">
					{@html iconSvg('pin', 18)}<span class="tool-label">Edit markers</span>
				</button>
				<a class="tool" href="{base}/maps/{map.id}/edit" title="Map settings">{@html iconSvg('compass', 18)}<span class="tool-label">Settings</span></a>
			{/if}
		</div>
	</div>

	<div class="map-body">
		<div class="map-stage" style="--marker-scale:{markerScale / 100}" class:placing class:measuring>
			{#if map.imageUrl}
				<div class="leaflet-host" bind:this={host} aria-label="{map.name} map. Use the arrow keys to pan and plus and minus to zoom; Tab moves between markers." role="application"></div>
			{:else}
				<div class="no-image"><p>This map has no image yet.</p>{#if canManage}<a class="btn" href="{base}/maps/{map.id}/edit">Upload an image</a>{/if}</div>
			{/if}

			<div class="zoom" aria-label="Zoom">
				<button onclick={() => lmap?.zoomIn()} aria-label="Zoom in">{@html iconSvg('plus', 18)}</button>
				<button onclick={() => lmap?.zoomOut()} aria-label="Zoom out">{@html iconSvg('minus', 18)}</button>
				<button onclick={() => lmap?.fitBounds([[-H, 0], [0, W]])} aria-label="Fit the whole map">{@html iconSvg('expand', 16)}</button>
			</div>

			{#if placing}<p class="hint-bar" role="status">{#if phone.current}Tap the map where the new marker goes. <button class="btn small ghost" onclick={() => (placing = false)}>Cancel</button>{:else}Click the map where the new marker goes. <kbd>Esc</kbd> cancels.{/if}</p>{/if}
			{#if measuring}
				<div class="hint-bar measure" role="status">
					{#if measurePts.length < 2}{phone.current ? 'Tap' : 'Click'} points on the map to measure.{:else}<strong>{measured}</strong>{#if !map.scale}<span class="sub">Set a scale in Map settings to measure in miles or km.</span>{/if}{/if}
					{#if measurePts.length}<button class="btn small ghost" onclick={() => (measurePts = [])}>Clear</button>{/if}
					<button class="btn small ghost" onclick={toggleMeasure}>Done</button>
				</div>
			{/if}
			{#if notice}<p class="toast" role="status">{notice}</p>{/if}
			{#if coord}<p class="coords" aria-hidden="true">{coord}</p>{/if}

			{#if showMinimap && map.imageUrl && view}
				<div class="minimap" style="aspect-ratio:{W} / {H}">
					<button class="mini-hit" onclick={minimapClick} aria-label="Minimap: click to move there"><img src={map.imageUrl} alt="" /></button>
					<span
						class="mini-view"
						style="left:{Math.max(0, view.x0) * 100}%;top:{Math.max(0, view.y0) * 100}%;width:{(Math.min(1, view.x1) - Math.max(0, view.x0)) * 100}%;height:{(Math.min(1, view.y1) - Math.max(0, view.y0)) * 100}%"
					></span>
					<button class="mini-close" onclick={() => (showMinimap = false)} aria-label="Hide minimap">{@html iconSvg('close', 12)}</button>
				</div>
			{:else if map.imageUrl}
				<button class="mini-open" onclick={() => (showMinimap = true)} aria-label="Show minimap" title="Show minimap">{@html iconSvg('minimap', 18)}</button>
			{/if}
		</div>

		{#if panel}
			<aside class="map-panel" aria-label={panel === 'layers' ? 'Layers and legend' : panel === 'edit' ? 'Marker editor' : 'Marker'}>
				<button class="panel-close icon-only" onclick={() => ((panel = null), (draft = null))} aria-label="Close panel">{@html iconSvg('close', 18)}</button>

				{#if panel === 'layers'}
					<h2>Layers</h2>
					<ul class="layer-list">
						<li>
							<label class="check"><input type="checkbox" bind:checked={showImage} /> Map image</label>
							{#if showImage}<input type="range" min="10" max="100" bind:value={imageOpacity} aria-label="Map image opacity" />{/if}
						</li>
						<li>
							<label class="check"><input type="checkbox" bind:checked={gridOn} /> Grid</label>
							{#if gridOn}
								<div class="sub-controls">
									<label>Shape <select bind:value={gridType}><option value="square">Squares</option><option value="hex">Hexes</option></select></label>
									<label>Size <input type="range" min="0.5" max="20" step="0.5" bind:value={gridSize} aria-label="Grid cell size" /></label>
									<label>Opacity <input type="range" min="5" max="100" step="5" bind:value={gridOpacity} aria-label="Grid opacity" /></label>
								</div>
							{/if}
						</li>
						<li><label class="check"><input type="checkbox" bind:checked={showLabels} /> Marker labels</label></li>
						<li><label class="check"><input type="checkbox" bind:checked={showMinimap} /> Minimap</label></li>
						<li><label>Marker size <input type="range" min="50" max="200" step="10" bind:value={markerScale} aria-label="Marker size" /> <span class="hint">{markerScale}%</span></label></li>
						{#if canManage}<li><label class="check"><input type="checkbox" bind:checked={showGmMarkers} /> GM-only markers</label></li>{/if}
					</ul>

					<h2>Legend</h2>
					{#if legend.length}
						<ul class="legend">
							{#each legend as c (c.id)}
								<li>
									<label class="check" class:off={hiddenCats.includes(c.id)}>
										<input type="checkbox" checked={!hiddenCats.includes(c.id)} onchange={(e) => (hiddenCats = e.currentTarget.checked ? hiddenCats.filter((x) => x !== c.id) : [...hiddenCats, c.id])} />
										<span class="dot" style="background:{c.color}">{@html iconSvg(c.icon, 12, 2.4)}</span>
										<span class="legend-name">{c.name}</span>
										<span class="count">{c.count}</span>
									</label>
								</li>
							{/each}
						</ul>
						<div class="legend-actions">
							<button class="btn small ghost" onclick={() => (hiddenCats = [])}>Show all</button>
							<button class="btn small ghost" onclick={() => (hiddenCats = legend.map((c) => c.id))}>Hide all</button>
						</div>
					{:else}
						<p class="empty">No marker categories.</p>
					{/if}

					{#if allTags.length}
						<h2>Tags</h2>
						<div class="tags">
							{#each allTags as t (t)}
								<button class="chip tag" class:accent={tagFilter === t} aria-pressed={tagFilter === t} onclick={() => (tagFilter = tagFilter === t ? null : t)}>#{t}</button>
							{/each}
						</div>
					{/if}
					<p class="hint">{shown.length} of {markers.length} markers shown.</p>
				{:else if panel === 'marker' && selected}
					{@const cat = categories.find((c) => c.id === selected.categoryId)}
					<article class="preview">
						{#if selected.imageUrl}<img class="preview-img" src={selected.imageUrl} alt="" />{/if}
						<p class="chips">
							<span class="dot" style="background:{selected.color}">{@html iconSvg(selected.icon, 12, 2.4)}</span>
							{#if cat}<span class="chip">{cat.name}</span>{/if}
							{#if selected.gmOnly}<span class="chip gm">GM only</span>{/if}
						</p>
						<h2>{selected.label}</h2>
						{#if selected.description}<p class="desc">{selected.description}</p>{/if}
						{#if selected.properties.length}
							<dl class="props">
								{#each selected.properties as p, i (i)}<dt>{p.name}</dt><dd>{p.value}</dd>{/each}
							</dl>
						{/if}
						{#if selected.tags.length}<p class="tags">{#each selected.tags as t (t)}<span class="chip">#{t}</span>{/each}</p>{/if}
						{#if selected.entry}
							<a class="entry-card panel" href={selected.entry.href}>
								<span class="kicker">{selected.entry.kindLabel}{selected.entry.gmOnly ? ' · GM only' : ''}</span>
								<strong>{selected.entry.name}</strong>
								{#if selected.entry.summary}<span class="entry-summary">{selected.entry.summary}</span>{/if}
								<span class="open">Open page {@html iconSvg('expand', 12)}</span>
							</a>
						{/if}
						<p class="where hint">{formatCoord(selected.x, selected.y, W, H, map.scale)}</p>
						{#if canManage}<button class="btn small" onclick={() => editMarker(selected)}>{@html iconSvg('pin', 16)} Edit marker</button>{/if}
					</article>
				{:else if panel === 'edit' && draft}
					{#key draft.id ?? `${draft.x},${draft.y}`}
						<MarkerEditor {draft} {categories} {entries} {error} {busy} onsave={saveDraft} ondelete={removeMarker} oncancel={() => ((draft = null), (panel = selectedId ? 'marker' : null))} />
					{/key}
				{/if}
			</aside>
		{/if}
	</div>
</div>

<style>
	.map-shell {
		--bar-h: auto;
		display: flex;
		flex-direction: column;
		height: 100dvh;
		margin: calc(-1 * var(--main-pad-top, 1rem)) calc(-1 * var(--main-pad-x, 1rem)) -4rem;
		background: var(--paper);
	}
	.map-shell.fullscreen {
		position: fixed;
		inset: 0;
		z-index: 1000;
		margin: 0;
		height: 100dvh;
	}
	:global(.map-shell:fullscreen) {
		margin: 0 !important;
	}
	.map-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 0.55rem 0.9rem;
		border-bottom: 1px solid var(--rule);
		background: var(--surface);
		z-index: 2;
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
	.crumb-folder {
		white-space: nowrap;
	}
	.crumbs h1 {
		margin: 0;
		font-size: 1.2rem;
		color: var(--ink);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.search {
		position: relative;
		flex: 0 1 16rem;
		min-width: 10rem;
	}
	.search input {
		width: 100%;
		padding: 0.45rem 0.6rem 0.45rem 2rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink);
		font: inherit;
	}
	.search-icon {
		position: absolute;
		left: 0.6rem;
		top: 50%;
		transform: translateY(-50%);
		color: var(--ink-3);
		display: grid;
	}
	.results {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		z-index: 1100;
		list-style: none;
		margin: 0;
		padding: 0.25rem;
		max-height: 18rem;
		overflow: auto;
	}
	.results button {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.4rem 0.5rem;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.results button:hover,
	.results button:focus-visible {
		background: var(--surface-2);
	}
	.results .none {
		padding: 0.5rem;
		color: var(--ink-3);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		align-items: center;
	}
	.tool {
		display: inline-flex;
		align-items: center;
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
	.tool:hover {
		background: var(--surface-2);
	}
	.tool.on {
		border-color: var(--accent);
		background: var(--accent-soft, var(--surface-2));
		color: var(--accent);
	}
	.tool.accent:not(.on) {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
		color: var(--on-accent, #fff);
	}
	.sep {
		width: 1px;
		height: 1.6rem;
		background: var(--rule);
		margin: 0 0.2rem;
	}
	.map-body {
		flex: 1;
		min-height: 0;
		display: flex;
		position: relative;
	}
	.map-stage {
		position: relative;
		flex: 1;
		min-width: 0;
		background: var(--surface-3);
	}
	.leaflet-host {
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--surface-3) 70%, #000 6%);
		font: inherit;
	}
	.map-stage.placing :global(.leaflet-container),
	.map-stage.measuring :global(.leaflet-container) {
		cursor: crosshair;
	}
	.no-image {
		display: grid;
		place-content: center;
		justify-items: center;
		height: 100%;
		color: var(--ink-3);
	}
	.zoom {
		position: absolute;
		top: 0.75rem;
		left: 0.75rem;
		z-index: 500;
		display: flex;
		flex-direction: column;
		border-radius: var(--radius-sm);
		overflow: hidden;
		box-shadow: var(--shadow);
		border: 1px solid var(--rule-strong);
	}
	.zoom button,
	.mini-open {
		display: grid;
		place-items: center;
		width: 2.4rem;
		height: 2.4rem;
		border: 0;
		background: var(--surface);
		color: var(--ink);
		cursor: pointer;
	}
	.zoom button + button {
		border-top: 1px solid var(--rule);
	}
	.zoom button:hover,
	.mini-open:hover {
		background: var(--surface-2);
	}
	.hint-bar {
		position: absolute;
		top: 0.75rem;
		left: 50%;
		transform: translateX(-50%);
		z-index: 500;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0.25rem 0.6rem;
		max-width: calc(100% - 7rem);
		padding: 0.4rem 0.8rem;
		border-radius: 999px;
		background: var(--surface);
		box-shadow: var(--shadow);
		border: 1px solid var(--rule-strong);
		font-size: 0.875rem;
	}
	.hint-bar.measure {
		border-radius: var(--radius);
	}
	.hint-bar .sub {
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	.toast {
		position: absolute;
		bottom: 3rem;
		left: 50%;
		transform: translateX(-50%);
		z-index: 600;
		margin: 0;
		padding: 0.4rem 0.9rem;
		border-radius: 999px;
		background: #1d1a16;
		color: #fff;
		font-weight: 700;
		font-size: 0.875rem;
	}
	.coords {
		position: absolute;
		left: 0.75rem;
		bottom: 0.75rem;
		z-index: 500;
		margin: 0;
		padding: 0.2rem 0.55rem;
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
		color: var(--ink-2);
		pointer-events: none;
	}
	.minimap {
		position: absolute;
		right: 0.75rem;
		bottom: 0.75rem;
		z-index: 500;
		width: min(11rem, 30%);
		max-height: 40%;
		border: 2px solid var(--surface);
		border-radius: var(--radius-sm);
		box-shadow: var(--shadow);
		overflow: hidden;
		background: var(--surface-2);
	}
	.mini-hit {
		display: block;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.mini-hit img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: fill;
	}
	.mini-view {
		position: absolute;
		border: 2px solid var(--accent);
		background: color-mix(in srgb, var(--accent) 15%, transparent);
		pointer-events: none;
	}
	.mini-close {
		position: absolute;
		top: 2px;
		right: 2px;
		display: grid;
		place-items: center;
		width: 1.25rem;
		height: 1.25rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: rgb(0 0 0 / 0.55);
		color: #fff;
		cursor: pointer;
	}
	.mini-open {
		position: absolute;
		right: 0.75rem;
		bottom: 0.75rem;
		z-index: 500;
		border-radius: var(--radius-sm);
		box-shadow: var(--shadow);
		border: 1px solid var(--rule-strong);
	}
	.map-panel {
		position: relative;
		width: 22rem;
		flex: none;
		overflow-y: auto;
		padding: 1rem;
		border-left: 1px solid var(--rule);
		background: var(--surface);
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.map-panel h2 {
		font-size: 1rem;
		margin: 0.4rem 0 0;
	}
	.panel-close {
		position: absolute;
		top: 0.5rem;
		right: 0.5rem;
		z-index: 1;
	}
	.layer-list,
	.legend {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.layer-list label,
	.legend label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		cursor: pointer;
	}
	.layer-list input[type='range'] {
		width: 100%;
	}
	.sub-controls {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.3rem 0 0.2rem 1.6rem;
		font-size: 0.875rem;
	}
	.sub-controls label {
		display: grid;
		grid-template-columns: 4.5rem 1fr;
		align-items: center;
	}
	.legend label.off {
		opacity: 0.5;
	}
	.legend-name {
		flex: 1;
	}
	.legend-actions {
		display: flex;
		gap: 0.25rem;
	}
	.count {
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--ink-3);
	}
	.dot {
		display: inline-grid;
		place-items: center;
		width: 1.35rem;
		height: 1.35rem;
		border-radius: 50%;
		color: #fff;
		flex: none;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin: 0;
	}
	.chip.tag {
		border: 0;
		cursor: pointer;
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
		margin: 0;
	}
	.preview {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}
	.preview h2 {
		font-family: var(--font-display);
		font-size: 1.4rem;
		margin: 0;
		padding-right: 2rem;
	}
	.preview-img {
		width: 100%;
		max-height: 12rem;
		object-fit: cover;
		border-radius: var(--radius-sm);
	}
	.chips {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin: 0;
	}
	.desc {
		margin: 0;
		white-space: pre-line;
		font-family: var(--font-lore);
	}
	.props {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.2rem 0.75rem;
		margin: 0;
		font-size: 0.9rem;
	}
	.props dt {
		font-weight: 700;
		color: var(--ink-2);
	}
	.props dd {
		margin: 0;
	}
	.entry-card {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.7rem 0.8rem;
		color: inherit;
		text-decoration: none;
	}
	.entry-card:hover {
		border-color: var(--accent);
	}
	.entry-card strong {
		font-family: var(--font-display);
		font-size: 1.1rem;
	}
	.entry-summary {
		color: var(--ink-2);
		font-size: 0.9rem;
	}
	.open {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--accent);
		font-weight: 700;
		font-size: 0.875rem;
	}

	/* markers (Leaflet places these outside Svelte's scope) */
	:global(.ledger-pin) {
		background: none;
		border: 0;
	}
	:global(.ledger-pin .pin-inner) {
		position: relative;
		display: block;
		width: 32px;
		height: 42px;
		transform: scale(var(--marker-scale, 1));
		transform-origin: 50% 100%;
		transition: transform 0.12s ease;
		filter: drop-shadow(0 2px 2px rgb(0 0 0 / 0.35));
	}
	:global(.ledger-pin .pin-shape) {
		position: absolute;
		inset: 0;
		width: 32px;
		height: 42px;
	}
	:global(.ledger-pin .pin-glyph) {
		position: absolute;
		top: 8px;
		left: 8px;
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		color: #fff;
	}
	:global(.ledger-pin:hover .pin-inner),
	:global(.ledger-pin:focus-visible .pin-inner),
	:global(.ledger-pin.selected .pin-inner) {
		transform: scale(calc(var(--marker-scale, 1) * 1.2));
	}
	:global(.ledger-pin:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
		border-radius: 50%;
	}
	:global(.ledger-pin.gm .pin-shape path) {
		stroke-dasharray: 4 3;
	}
	:global(.ledger-pin.draft .pin-inner) {
		opacity: 0.85;
		animation: pin-bob 1s ease-in-out infinite alternate;
	}
	@keyframes pin-bob {
		to {
			transform: translateY(-4px) scale(var(--marker-scale, 1));
		}
	}
	:global(.ledger-pin-label) {
		background: color-mix(in srgb, var(--surface) 94%, transparent);
		border: 1px solid var(--rule-strong);
		box-shadow: none;
		color: var(--ink);
		font: 700 0.75rem/1.2 var(--font-ui);
		padding: 0.1rem 0.4rem;
	}
	:global(.ledger-pin-label::before) {
		display: none;
	}

	.back {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.map-shell {
			flex: 1;
			min-height: 0;
			height: auto;
			margin: 0;
		}
		.map-shell.fullscreen {
			height: 100dvh;
			padding-bottom: env(safe-area-inset-bottom);
		}
		/* name and search on top, the map, then the tools within reach of a thumb */
		.map-bar {
			display: contents;
		}
		.crumbs {
			flex: none;
			gap: 0.75rem;
			padding: env(safe-area-inset-top) 0.75rem 0 0.6rem;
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
		.crumbs > span[aria-hidden],
		.crumb-folder {
			display: none;
		}
		.back {
			display: grid;
		}
		.crumbs h1 {
			font-size: 1.0625rem;
		}
		.search {
			flex: none;
			padding: 0 0.6rem 0.5rem;
			background: var(--sidebar-bg, var(--bar));
			border-bottom: 1px solid var(--rule);
			z-index: 900;
		}
		.search input {
			padding-left: 2.4rem;
		}
		.search-icon {
			left: 1.3rem;
			top: 1.375rem;
		}
		.results {
			left: 0.6rem;
			right: 0.6rem;
			background: var(--surface);
		}
		.results button {
			min-height: 2.75rem;
		}
		.tools {
			order: 3;
			flex: none;
			flex-wrap: nowrap;
			justify-content: safe center;
			gap: 0;
			overflow-x: auto;
			scrollbar-width: none;
			background: var(--sidebar-bg, var(--bar));
			border-top: 1px solid var(--rule);
		}
		.tool,
		.tool.accent:not(.on) {
			flex: 1 0 auto;
			flex-direction: column;
			justify-content: center;
			gap: 0.25rem;
			min-width: 4.1rem;
			min-height: 3.4rem;
			padding: 0.3rem 0.4rem;
			border: 0;
			border-radius: 0;
			background: none;
			color: var(--ink);
			font-size: 0.6875rem;
			font-weight: 600;
		}
		.tool.accent:not(.on) {
			color: var(--accent);
		}
		.tool.on {
			background: var(--accent-soft);
			color: var(--accent);
		}
		.sep {
			margin: 0;
			flex: none;
		}
		.map-panel {
			position: absolute;
			inset: auto 0 0;
			z-index: 800;
			width: auto;
			max-height: 58%;
			border-left: 0;
			border-top: 1px solid var(--rule-strong);
			border-radius: 14px 14px 0 0;
		}
		.layer-list label,
		.legend label {
			min-height: 2.75rem;
		}
		/* touch targets: bigger buttons, and room around each pin */
		.zoom button,
		.mini-open {
			width: 2.9rem;
			height: 2.9rem;
		}
		:global(.ledger-pin)::before {
			content: '';
			position: absolute;
			inset: -4px -8px -8px;
		}
		.hint-bar {
			left: 4.4rem;
			right: 0.75rem;
			transform: none;
			max-width: none;
			border-radius: 10px;
		}
		/* follows a mouse; a finger leaves it stuck */
		.coords {
			display: none;
		}
		.minimap {
			width: 7rem;
		}
		.mini-close {
			width: 2rem;
			height: 2rem;
		}
		.has-panel .minimap,
		.has-panel .mini-open {
			display: none;
		}
	}
	@media (min-width: 641px) and (max-width: 860px), (min-width: 560px) and (max-width: 960px) and (max-height: 500px) {
		.map-shell {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(12rem, 20rem);
			grid-template-rows: auto minmax(0, 1fr) auto;
		}
		.search {
			display: flex;
			align-items: center;
			padding: 0 0.6rem;
		}
		.search-icon {
			top: 50%;
		}
		.crumbs {
			border-bottom: 1px solid var(--rule);
		}
		.map-body,
		.tools {
			grid-column: 1 / -1;
		}
		.map-panel {
			inset: 0 0 0 auto;
			width: min(22rem, 50%);
			max-height: none;
			border-top: 0;
			border-left: 1px solid var(--rule-strong);
			border-radius: 0;
		}
	}
	@media (min-width: 560px) and (max-width: 960px) and (max-height: 500px) {
		.tool,
		.tool.accent:not(.on) {
			flex-direction: row;
			min-height: 2.75rem;
		}
	}
</style>
