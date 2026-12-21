/**
 * Plain-data Skyways plan primitives (Run, Pad, Patch), core markers, and per-layer caching.
 * Reuses cached child layers when earlier siblings and inputs are unchanged; loads skip geometry (A8).
 */

import type { CitySnapshot } from '../city/city-snapshot.ts';
import type { PathPlan } from '../paths/path-plan.ts';
import type { LinkLoad, LinkReport, Port, Section, Vec2, Vec3 } from '../ports.ts';
import type { Space } from '../space/space.ts';
import type { SpaceComplex } from '../space/space-complex.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { auditLayers, type SkywayAudit } from './audit.ts';
import { createClearanceWorld, type SkywayWorldIndex } from './clearance-world.ts';
import { SkywayReservations } from './reservations.ts';
import { buildSkywayLayer } from './skyway-dispatch.ts';
import { type SkywayPattern, type SkywaysInputs, sameGeometryInputs } from './skyway-options.ts';

/** Sampled 3D deck centerline with variable left/right widths (primitive 1 of 3). */
export interface SkywayRun {
	readonly key: string;
	readonly child: string;
	readonly kind: 'chord' | 'adapter' | 'gallery' | 'spine' | 'spiral';
	readonly sections: readonly Section[];
	readonly thickness: number;
	readonly grade: number;
	readonly length: number;
	readonly rise: number;
	readonly fromPort?: string;
	readonly toPort?: string;
	readonly capStart?: 'none' | 'flat' | 'round';
	readonly capEnd?: 'none' | 'flat' | 'round';
}

/** Rounded horizontal 2D deck slab at world elevation y (primitive 2 of 3). */
export interface SkywayPad {
	readonly key: string;
	readonly child: string;
	readonly outer: readonly Vec2[];
	readonly holes: readonly (readonly Vec2[])[];
	readonly y: number;
	readonly thickness: number;
}

/** General 3D vertex grid for sloped fillets, facade flares, and off-ramps (primitive 3 of 3). */
export interface SkywayPatch {
	readonly key: string;
	readonly child: string;
	readonly grid: readonly (readonly Vec3[])[];
	readonly thickness: number;
}

/** Internal vertical core marker emitted when steep verticality resolves via 'needs-core'. */
export interface SkywayCoreMarker {
	readonly key: string;
	readonly child: string;
	readonly unit: string;
	readonly center: Vec2;
	readonly radius: number;
	readonly bottomY: number;
	readonly topY: number;
}

/** Geometry and reports produced by one Skyways layer (rebuilt independently per child). */
export interface SkywayLayerPlan {
	readonly key: string;
	readonly pattern: SkywayPattern;
	/** Monotonic geometric revision for this layer; unchanged when only loads change (A8). */
	readonly revision: number;
	readonly runs: readonly SkywayRun[];
	readonly pads: readonly SkywayPad[];
	readonly patches: readonly SkywayPatch[];
	readonly cores: readonly SkywayCoreMarker[];
	readonly reports: readonly LinkReport[];
}

/** Complete frozen Skyways snapshot shared by CPU queries and the GPU overlay. */
export interface SkywayPlan {
	/** Monotonic geometric revision across all layers; unchanged on loads-only edits (A8). */
	readonly revision: number;
	/** Increments whenever LinkLoad values change without rebuilding geometry (A8). */
	readonly loadRevision: number;
	readonly layers: readonly SkywayLayerPlan[];
	readonly reports: readonly LinkReport[];
	readonly loads: ReadonlyMap<string, LinkLoad>;
	readonly ports: readonly Port[];
}

/** Upstream scene snapshots read by SkywayCache during one sync pass. */
export interface SkywayUpstream {
	readonly city: CitySnapshot;
	readonly pathPlan: PathPlan;
	readonly surface: TerrainSurface;
	readonly halfWorld: number;
	readonly floorHeight: number;
	readonly space?: Space;
	readonly spaceComplex?: SpaceComplex;
}

/** Descriptor for one ordered layer node evaluated by SkywayCache. */
export interface SkywayLayerSpec {
	readonly owner: object;
	readonly key: string;
	readonly inputs: SkywaysInputs;
}

interface LayerCacheEntry {
	readonly key: string;
	readonly inputs: SkywaysInputs;
	readonly before: SkywayReservations;
	readonly layer: SkywayLayerPlan;
	readonly after: SkywayReservations;
}

const blankPlan: SkywayPlan = Object.freeze({
	revision: 0,
	loadRevision: 0,
	layers: Object.freeze([]),
	reports: Object.freeze([]),
	loads: new Map(),
	ports: Object.freeze([])
});

/** Returns a stable frozen empty SkywayPlan when detached or missing dependencies. */
export function emptySkywayPlan(): SkywayPlan {
	return blankPlan;
}

/**
 * Keeps one plan current. Every read compares the inputs with the cached ones, so callers never
 * invalidate it: unchanged layers are reused and load edits leave the geometry untouched (A8).
 */
export class SkywayCache {
	private upstream?: SkywayUpstream;
	private world?: SkywayWorldIndex;
	private ports: readonly Port[] = blankPlan.ports;
	private entries: ReadonlyMap<object, LayerCacheEntry> = new Map();
	private last = blankPlan;

	/** Returns the previous plan, or a new one when upstream, layers or loads differ. */
	read(
		upstream: SkywayUpstream,
		specs: readonly SkywayLayerSpec[],
		loads: ReadonlyMap<string, LinkLoad>
	): SkywayPlan {
		const upstreamChanged = !sameUpstream(this.upstream, upstream);
		const world = this.world && !upstreamChanged ? this.world : this.resetWorld(upstream);
		const layers = this.evaluate(world, upstream, specs);
		const { last } = this;
		const layersChanged = upstreamChanged || !sameItems(layers, last.layers);
		const loadsChanged = !sameItems([...loads.values()], [...last.loads.values()]);
		if (!layersChanged && !loadsChanged) return last;
		this.last = Object.freeze({
			revision: last.revision + Number(layersChanged),
			loadRevision: last.loadRevision + Number(loadsChanged),
			layers: layersChanged ? Object.freeze(layers) : last.layers,
			reports: layersChanged
				? Object.freeze(layers.flatMap((layer) => layer.reports))
				: last.reports,
			loads,
			ports: this.ports
		});
		return this.last;
	}

	/** Rechecks a plan of this cache with each layer's own metrics, in the world it was routed in. */
	audit({ layers }: SkywayPlan): SkywayAudit {
		const routed = [...this.entries.values()].filter(({ layer }) => layers.includes(layer));
		return auditLayers(this.world?.clearance, routed);
	}

	private resetWorld(upstream: SkywayUpstream): SkywayWorldIndex {
		const { city, pathPlan, surface, halfWorld, space } = upstream;
		this.upstream = upstream;
		this.entries = new Map();
		this.ports = Object.freeze([...city.ports, ...pathPlan.ports]);
		const docks = city.ports.filter(({ kind }) => kind !== 'core' && kind !== 'ground');
		this.world = {
			clearance: createClearanceWorld(city.units, surface, pathPlan, halfWorld, space),
			portByKey: new Map(this.ports.map((port) => [port.key, port])),
			docksByUnit: Map.groupBy(docks, (port) => port.unit),
			unitByKey: new Map(city.units.map((unit) => [unit.key, unit]))
		};
		return this.world;
	}

	/** Builds layers in priority order; each one sees the reservations of all earlier layers. */
	private evaluate(
		world: SkywayWorldIndex,
		upstream: SkywayUpstream,
		specs: readonly SkywayLayerSpec[]
	): SkywayLayerPlan[] {
		const entries = new Map<object, LayerCacheEntry>();
		let before = noReservations;
		for (const spec of specs) {
			const hit = this.entries.get(spec.owner);
			const entry =
				hit && canReuse(hit, spec, before)
					? hit
					: buildEntry(world, upstream, spec, before, (hit?.layer.revision ?? 0) + 1);
			entries.set(spec.owner, entry);
			before = entry.after;
		}
		this.entries = entries;
		return Array.from(entries.values(), (entry) => entry.layer);
	}
}

const noReservations = new SkywayReservations();

function buildEntry(
	world: SkywayWorldIndex,
	upstream: SkywayUpstream,
	spec: SkywayLayerSpec,
	before: SkywayReservations,
	revision: number
): LayerCacheEntry {
	const after = before.clone();
	const layer = buildSkywayLayer(world, upstream, spec, revision, after);
	return { key: spec.key, inputs: spec.inputs, before, layer, after };
}

function canReuse(hit: LayerCacheEntry, spec: SkywayLayerSpec, before: SkywayReservations) {
	return (
		hit.key === spec.key && sameGeometryInputs(hit.inputs, spec.inputs) && hit.before.equals(before)
	);
}

function sameItems<T>(first: readonly T[], second: readonly T[]): boolean {
	return first.length === second.length && first.every((item, i) => item === second[i]);
}

function sameUpstream(prev: SkywayUpstream | undefined, next: SkywayUpstream): boolean {
	return (
		prev !== undefined &&
		prev.city === next.city &&
		prev.pathPlan === next.pathPlan &&
		prev.surface === next.surface &&
		prev.spaceComplex === next.spaceComplex
	);
}
