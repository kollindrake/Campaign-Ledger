import type { CustomTile, HexBorder, HexMap, MapPin, TileGroup } from '#lib/types';
import { canonicalEdge, center, disk, edgeAt, inBounds, key, line, mapSize, parseKey, type Cell } from './geometry';
import { DEFAULT_TILE, tileIndex, type ResolvedTile } from './tiles';

// Editor state shared by the map workspace components. The map itself is a
// plain object (thousands of cells would be slow behind deep proxies); every
// change goes through a method here, which bumps `rev` so the canvas redraws
// and the autosave notices.

export type Tool = 'pan' | 'brush' | 'line' | 'eraser' | 'eyedropper' | 'area' | 'fill' | 'pin';
export type SidebarTab = 'terrain' | 'icon' | 'border' | 'props';
export type PaintLayer = 'terrain' | 'icon' | 'border';
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

interface Snapshot {
	cols: number;
	rows: number;
	defaultTile: string;
	cells: Record<string, string>;
	icons: Record<string, string>;
	borders: HexBorder[];
	pins: MapPin[];
}

const HISTORY = 60;

export class MapEditor {
	map: HexMap;
	readonly canEdit: boolean;
	readonly slug: string;

	rev = $state(0);
	name = $state('');
	cols = $state(0);
	rows = $state(0);
	defaultTile = $state(DEFAULT_TILE);

	tiles = $state<CustomTile[]>([]);
	groups = $state<TileGroup[]>([]);
	index = $derived<Map<string, ResolvedTile>>(tileIndex(this.tiles));

	tool = $state<Tool>('pan');
	tab = $state<SidebarTab>('terrain');
	paintLayer = $state<PaintLayer>('terrain');
	terrainTile = $state('grassland');
	iconTile = $state('city');
	borderColor = $state('#d23c3c');
	brushSize = $state(0);

	showPins = $state(true);
	pinsLocked = $state(true);
	showGrid = $state(true);
	showCoords = $state(false);

	status = $state<SaveStatus>('saved');
	saveError = $state('');
	undoCount = $state(0);
	redoCount = $state(0);

	private undoStack: Snapshot[] = [];
	private redoStack: Snapshot[] = [];
	private savedRev = 0;
	private saving = false;

	constructor(map: HexMap, tiles: CustomTile[], groups: TileGroup[], canEdit: boolean, slug: string) {
		this.map = structuredClone(map);
		this.name = map.name;
		this.cols = map.cols;
		this.rows = map.rows;
		this.defaultTile = map.defaultTile;
		this.tiles = tiles;
		this.groups = groups;
		this.canEdit = canEdit;
		this.slug = slug;
		this.tool = canEdit ? 'brush' : 'pan';
	}

	// ---------- bookkeeping ----------

	private touch() {
		this.rev++;
		if (this.canEdit && !this.saving && this.status !== 'conflict') this.status = 'dirty';
	}

	private snap(): Snapshot {
		const m = this.map;
		return structuredClone({ cols: m.cols, rows: m.rows, defaultTile: m.defaultTile, cells: m.cells, icons: m.icons, borders: m.borders, pins: m.pins });
	}

	private restore(s: Snapshot) {
		Object.assign(this.map, structuredClone(s));
		this.cols = s.cols;
		this.rows = s.rows;
		this.defaultTile = s.defaultTile;
		this.touch();
	}

	/** Call once before a change (or at the start of a drag) so it can be undone. */
	checkpoint() {
		this.undoStack.push(this.snap());
		if (this.undoStack.length > HISTORY) this.undoStack.shift();
		this.redoStack = [];
		this.syncCounts();
	}

	/** Undo the most recent checkpoint without adding a redo entry (e.g. cancelled touch dab on long-press). */
	revertCheckpoint(restoreSaved = false) {
		const s = this.undoStack.pop();
		if (!s) return;
		Object.assign(this.map, structuredClone(s));
		this.cols = s.cols;
		this.rows = s.rows;
		this.defaultTile = s.defaultTile;
		this.rev++;
		if (restoreSaved) {
			this.savedRev = this.rev;
			this.status = 'saved';
		} else if (this.canEdit) {
			this.status = 'dirty';
		}
		this.syncCounts();
	}

	private syncCounts() {
		this.undoCount = this.undoStack.length;
		this.redoCount = this.redoStack.length;
	}

	undo() {
		const s = this.undoStack.pop();
		if (!s) return;
		this.redoStack.push(this.snap());
		this.restore(s);
		this.syncCounts();
	}

	redo() {
		const s = this.redoStack.pop();
		if (!s) return;
		this.undoStack.push(this.snap());
		this.restore(s);
		this.syncCounts();
	}

	setTab(tab: SidebarTab) {
		this.tab = tab;
		if (tab !== 'props') this.paintLayer = tab;
	}

	tile(id: string | undefined): ResolvedTile | undefined {
		return id ? this.index.get(id) : undefined;
	}

	terrainAt(c: number, r: number) {
		return this.map.cells[key(c, r)] ?? this.map.defaultTile;
	}

	// ---------- painting ----------

	private inMap = (p: Cell) => inBounds(p.c, p.r, this.map.cols, this.map.rows);

	private setCell(p: Cell, erase: boolean) {
		const k = key(p.c, p.r);
		if (this.paintLayer === 'icon') {
			if (erase) delete this.map.icons[k];
			else this.map.icons[k] = this.iconTile;
		} else {
			if (erase || this.terrainTile === this.map.defaultTile) delete this.map.cells[k];
			else this.map.cells[k] = this.terrainTile;
		}
	}

	/** Brush or eraser dab at a cell, honouring brush size. */
	dab(cell: Cell, erase: boolean) {
		for (const p of disk(cell, this.brushSize)) if (this.inMap(p)) this.setCell(p, erase);
		this.touch();
	}

	paintLine(a: Cell, b: Cell, erase: boolean) {
		for (const m of line(a, b)) for (const p of disk(m, this.brushSize)) if (this.inMap(p)) this.setCell(p, erase);
		this.touch();
	}

	paintArea(x0: number, y0: number, x1: number, y1: number, erase: boolean) {
		const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
		const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
		for (let c = 0; c < this.map.cols; c++) {
			for (let r = 0; r < this.map.rows; r++) {
				const m = center(c, r);
				if (m.x >= ax && m.x <= bx && m.y >= ay && m.y <= by) this.setCell({ c, r }, erase);
			}
		}
		this.touch();
	}

	floodFill(start: Cell) {
		if (!this.inMap(start)) return;
		const read = (p: Cell) => (this.paintLayer === 'icon' ? (this.map.icons[key(p.c, p.r)] ?? '') : this.terrainAt(p.c, p.r));
		const target = read(start);
		const next = this.paintLayer === 'icon' ? this.iconTile : this.terrainTile;
		if (target === next) return;
		const seen = new Set<string>([key(start.c, start.r)]);
		const queue = [start];
		while (queue.length) {
			const p = queue.pop()!;
			this.setCell(p, false);
			for (const n of disk(p, 1)) {
				const k = key(n.c, n.r);
				if (seen.has(k) || !this.inMap(n) || read(n) !== target) continue;
				seen.add(k);
				queue.push(n);
			}
		}
		this.touch();
	}

	/** Border brush: set (or erase) the hex edge nearest to a world point. */
	borderAt(x: number, y: number, erase: boolean) {
		const hit = edgeAt(x, y);
		if (hit.dist < 0.35 || !this.inMap(hit)) return;
		const k = canonicalEdge(hit.c, hit.r, hit.e, this.map.cols, this.map.rows);
		const i = this.map.borders.findIndex((b) => b.c === k.c && b.r === k.r && b.e === k.e);
		if (erase) {
			if (i < 0) return;
			this.map.borders.splice(i, 1);
		} else if (i >= 0) {
			if (this.map.borders[i].color === this.borderColor) return;
			this.map.borders[i].color = this.borderColor;
		} else {
			this.map.borders.push({ ...k, color: this.borderColor });
		}
		this.touch();
	}

	/** Eyedropper: pick up whatever is on the active layer, falling back to terrain. */
	pick(cell: Cell) {
		if (!this.inMap(cell)) return;
		const k = key(cell.c, cell.r);
		if (this.paintLayer === 'icon' && this.map.icons[k]) {
			this.iconTile = this.map.icons[k];
		} else {
			this.terrainTile = this.terrainAt(cell.c, cell.r);
			this.setTab('terrain');
		}
		this.tool = 'brush';
	}

	// ---------- map properties ----------

	rename(name: string) {
		this.name = name;
		this.map.name = name;
		this.touch();
	}

	resize(cols: number, rows: number) {
		if (cols === this.map.cols && rows === this.map.rows) return;
		this.checkpoint();
		const m = this.map;
		m.cols = cols;
		m.rows = rows;
		for (const layer of [m.cells, m.icons]) {
			for (const k of Object.keys(layer)) {
				const p = parseKey(k);
				if (!inBounds(p.c, p.r, cols, rows)) delete layer[k];
			}
		}
		m.borders = m.borders.filter((b) => inBounds(b.c, b.r, cols, rows));
		const size = mapSize(cols, rows);
		m.pins = m.pins.filter((p) => p.x <= size.w && p.y <= size.h);
		this.cols = cols;
		this.rows = rows;
		this.touch();
	}

	setDefaultTile(id: string) {
		if (id === this.map.defaultTile) return;
		this.checkpoint();
		const m = this.map;
		// cells that were showing the old default keep it explicitly
		for (let c = 0; c < m.cols; c++) for (let r = 0; r < m.rows; r++) if (!m.cells[key(c, r)]) m.cells[key(c, r)] = m.defaultTile;
		for (const k of Object.keys(m.cells)) if (m.cells[k] === id) delete m.cells[k];
		m.defaultTile = id;
		this.defaultTile = id;
		this.touch();
	}

	// ---------- pins ----------

	addPin(pin: MapPin) {
		this.checkpoint();
		this.map.pins.push(pin);
		this.touch();
	}

	updatePin(id: string, patch: Partial<MapPin>) {
		const p = this.map.pins.find((x) => x.id === id);
		if (!p) return;
		this.checkpoint();
		Object.assign(p, patch);
		this.touch();
	}

	/** Move without a checkpoint (the drag start already took one). */
	movePin(id: string, x: number, y: number) {
		const p = this.map.pins.find((q) => q.id === id);
		if (!p) return;
		const size = mapSize(this.map.cols, this.map.rows);
		p.x = Math.min(size.w, Math.max(0, x));
		p.y = Math.min(size.h, Math.max(0, y));
		this.touch();
	}

	removePin(id: string) {
		this.checkpoint();
		this.map.pins = this.map.pins.filter((p) => p.id !== id);
		this.touch();
	}

	// ---------- custom tiles (already saved on the server by the dialog) ----------

	setTiles(tiles: CustomTile[]) {
		this.tiles = tiles;
		const ids = new Set(this.index.keys());
		const m = this.map;
		for (const layer of [m.cells, m.icons]) for (const k of Object.keys(layer)) if (!ids.has(layer[k])) delete layer[k];
		if (!ids.has(m.defaultTile)) {
			m.defaultTile = DEFAULT_TILE;
			this.defaultTile = DEFAULT_TILE;
		}
		if (!ids.has(this.terrainTile)) this.terrainTile = 'grassland';
		if (!ids.has(this.iconTile)) this.iconTile = 'city';
		this.rev++;
	}

	// ---------- saving ----------

	payload() {
		const m = this.map;
		return {
			name: m.name,
			cols: m.cols,
			rows: m.rows,
			defaultTile: m.defaultTile,
			cells: m.cells,
			icons: m.icons,
			borders: m.borders,
			pins: m.pins,
			updatedAt: m.updatedAt
		};
	}

	async save() {
		if (!this.canEdit || this.saving || this.status === 'conflict') return;
		if (!this.map.name.trim()) {
			this.status = 'error';
			this.saveError = 'Give the map a name before saving.';
			return;
		}
		const rev = this.rev;
		this.saving = true;
		this.status = 'saving';
		try {
			const res = await fetch(`/c/${this.slug}/maps/api/${this.map.id}`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(this.payload())
			});
			const body = await res.json().catch(() => ({}));
			if (res.status === 409) {
				this.status = 'conflict';
				this.saveError = typeof body.message === 'string' && body.message ? body.message : 'This map changed elsewhere — reload';
				return;
			}
			if (!res.ok) {
				throw new Error(body.message ?? `The server answered ${res.status}.`);
			}
			if (body.map?.updatedAt) this.map.updatedAt = body.map.updatedAt;
			if (body.map?.updatedBy) this.map.updatedBy = body.map.updatedBy;
			this.savedRev = rev;
			this.saveError = '';
			this.status = this.rev === rev ? 'saved' : 'dirty';
		} catch (e) {
			this.status = 'error';
			this.saveError = e instanceof Error ? e.message : 'Could not save the map.';
		} finally {
			this.saving = false;
		}
	}

	get unsaved() {
		return this.canEdit && this.rev !== this.savedRev && this.status !== 'saved';
	}
}
