/** Streams a bounded square of world tiles into reusable RG32F array layers. */

import * as THREE from 'three/webgpu';
import { layout, submerged } from '../sim/terrain/terrain-raster.ts';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';

interface Tile {
	/** Signed world tile coordinates and wrapped texture layer. */
	readonly x: number;
	readonly z: number;
	readonly page: number;
	/** Lower scores load first. */
	readonly priority: number;
}

interface Resident extends Tile {
	/** Draw the water layer only where a fixed or migrating channel can be visible. */
	readonly water: boolean;
	/** Only river tiles retain a writer for absolute phase changes. */
	readonly migrate: ReturnType<TerrainSurface['fillTile']>;
}

/** Six tile rings fit 169 layers within WebGPU's guaranteed 256. Lead is in tile widths. */
const budget = { rings: 6, perFrame: 4, lead: 0.25, descriptorSize: 3 } as const;
/** Cells per edge. Six tiles at 6 m pitch span a 1,800 m radius. */
export const tileCells = 50;
/** One extra sample on every edge keeps central differences identical across pages. */
export const halo = 1;
const pageCells = tileCells + 2 * halo;
const side = pageCells + 1;
const pageLength = side * side * layout.stride;
/** Fractional tile offset to its center for scheduling and coverage. */
const TILE_CENTER = 0.5;
const width = 2 * budget.rings + 1;
const capacity = width * width;

/** Normalizes the public renderer radius before changing active resources. */
export function checkedHorizon(value: number | null): number | null {
	if (value === null || value === 0) return null;
	if (!Number.isFinite(value) || value < 0)
		throw new RangeError('horizon must be finite and positive, zero or null');
	return value;
}

/** Keeps samples on the simulation lattice. Only large radii require a coarser integer stride. */
export function horizonSpacing(spacing: number, radius: number): number {
	return spacing * Math.max(1, Math.ceil(radius / (spacing * tileCells * budget.rings)));
}

/** A8 camera crossings change membership. TerrainTiles owns disposal of the texture and attribute. */
export class TerrainHorizon {
	/** Texture layers per row for world-space grid sampling. */
	readonly width = width;
	private readonly pixels = new Float32Array(pageLength * capacity);
	readonly texture = new THREE.DataArrayTexture(this.pixels, side, side, capacity);
	readonly descriptors = new THREE.InstancedBufferAttribute(
		new Float32Array(capacity * budget.descriptorSize),
		budget.descriptorSize
	);
	readonly origin = new THREE.Vector3();
	private readonly residents = new Map<number, Resident>();
	private pending: Tile[] = [];
	private wetPages = 0;
	private column = Infinity;
	private row = Infinity;
	private surface?: TerrainSurface;

	/** Allocates the complete pool once, including the dense draw list. */
	constructor(
		readonly spacing: number,
		readonly radius: number
	) {
		this.texture.format = THREE.RGFormat;
		this.texture.type = THREE.FloatType;
		this.descriptors.setUsage(THREE.DynamicDrawUsage);
	}

	/** Number of valid descriptors at the front of the buffer. */
	get count(): number {
		return this.residents.size;
	}

	/** The water draw consumes only the wet prefix of the shared instance list. */
	get waterCount(): number {
		return this.wetPages;
	}

	/** Returns the fully covered radius in meters, hiding gaps during startup and teleports. */
	stream(surface: TerrainSurface, focus: THREE.Vector3, forward: THREE.Vector3): number {
		const span = this.spacing * tileCells;
		const column = Math.floor(focus.x / span);
		const row = Math.floor(focus.z / span);
		if (surface.field !== this.surface?.field) {
			this.residents.clear();
			this.column = Infinity;
		} else if (surface.phase !== this.surface.phase) this.migrate(surface.phase);
		this.surface = surface;
		if (column !== this.column || row !== this.row) {
			this.column = column;
			this.row = row;
			this.origin.set(column * span, 0, row * span);
			this.select(focus, forward, span);
		}
		if (!this.pending.length) return this.radius;
		for (const tile of this.pending.splice(0, budget.perFrame)) this.load(surface, tile);
		this.publish();
		let covered = this.radius;
		for (const tile of this.pending) {
			const offsetX = Math.abs((tile.x + TILE_CENTER) * span - focus.x) - span / 2;
			const offsetZ = Math.abs((tile.z + TILE_CENTER) * span - focus.z) - span / 2;
			covered = Math.min(covered, Math.hypot(Math.max(0, offsetX), Math.max(0, offsetZ)));
		}
		return covered;
	}

	private select(focus: THREE.Vector3, forward: THREE.Vector3, span: number): void {
		const rings = Math.min(budget.rings, Math.ceil(this.radius / span));
		const diameter = 2 * rings + 1;
		this.pending.length = 0;
		for (const tile of this.residents.values()) {
			const distance = Math.max(Math.abs(tile.x - this.column), Math.abs(tile.z - this.row));
			if (distance > rings) this.residents.delete(tile.page);
		}
		for (let i = 0; i < diameter * diameter; i++) {
			const x = this.column + (i % diameter) - rings;
			const z = this.row + Math.floor(i / diameter) - rings;
			const page = wrap(x) + width * wrap(z);
			if (this.residents.has(page)) continue;
			const offsetX = x + TILE_CENTER - focus.x / span;
			const offsetZ = z + TILE_CENTER - focus.z / span;
			const priority =
				offsetX * offsetX +
				offsetZ * offsetZ -
				budget.lead * (offsetX * forward.x + offsetZ * forward.z);
			this.pending.push({ x, z, page, priority });
		}
		this.pending.sort((first, last) => first.priority - last.priority);
	}

	private load(surface: TerrainSurface, tile: Tile): void {
		const { x, z, page } = tile;
		const start = page * pageLength;
		const target = this.pixels.subarray(start, start + pageLength);
		const migrate = surface.fillTile(
			x * tileCells - halo,
			z * tileCells - halo,
			this.spacing,
			pageCells,
			target
		);
		const water = surface.waterEnabled && (Boolean(migrate) || hasWater(target));
		this.residents.set(page, { ...tile, migrate, water });
		this.texture.addLayerUpdate(page);
		this.texture.needsUpdate = true;
	}

	private migrate(phase: number): void {
		for (const { page, migrate } of this.residents.values()) {
			if (!migrate) continue;
			migrate(phase);
			this.texture.addLayerUpdate(page);
			this.texture.needsUpdate = true;
		}
	}

	/** Local origins in cell units make both sides of each shared edge exactly equal. */
	private publish(): void {
		this.wetPages = 0;
		let dry = this.count;
		for (const { x, z, page, water } of this.residents.values()) {
			const index = water ? this.wetPages++ : --dry;
			const column = (x - this.column) * tileCells;
			const row = (z - this.row) * tileCells;
			this.descriptors.setXYZ(index, column, row, page);
		}
		this.descriptors.needsUpdate = true;
	}
}

/** Any window up to width × width maps bijectively to its slots, including negative origins. */
function wrap(index: number): number {
	return ((index % width) + width) % width;
}

/** A linear triangle cannot contain water if every vertex is dry. Scan once per new page. */
function hasWater(pixels: Float32Array): boolean {
	for (let index = 0; index < pixels.length; index += layout.stride) {
		if (submerged(pixels, index)) return true;
	}
	return false;
}
