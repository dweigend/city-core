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
import { createClearanceWorld } from './clearance.ts';
import type { SkywayWorldIndex } from './pattern-requests.ts';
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
	readonly priorDigest: string;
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

/** Owns incremental per-child Skyways evaluation and isolates LinkLoad updates from geometry. */
export class SkywayCache {
	private geoRevision = 0;
	private loadRevision = 0;
	private upstream?: SkywayUpstream;
	private world?: SkywayWorldIndex;
	private ports: readonly Port[] = Object.freeze([]);
	private entries = new Map<object, LayerCacheEntry>();
	private last?: SkywayPlan;

	/** Marks geometric structure dirty while keeping unchanged prefix children cached. */
	invalidateGeometry(): void {
		this.last = undefined;
	}

	/** Updates live LinkLoad values without bumping geometric revision or rebuilding layers (A8). */
	updateLoads(loads: ReadonlyMap<string, LinkLoad>): void {
		this.loadRevision++;
		if (this.last)
			this.last = Object.freeze({ ...this.last, loadRevision: this.loadRevision, loads });
	}

	/** Reads or incrementally rebuilds the plan for the supplied upstream snapshots and layers. */
	read(
		upstream: SkywayUpstream,
		specs: readonly SkywayLayerSpec[],
		loads: ReadonlyMap<string, LinkLoad>
	): SkywayPlan {
		const upstreamChanged = !sameUpstream(this.upstream, upstream);
		if (!upstreamChanged && this.last) return this.last;
		if (upstreamChanged) this.resetWorld(upstream);
		const { layers, changed } = this.evaluate(specs);
		if (changed || upstreamChanged || !this.last) this.geoRevision++;
		this.last = Object.freeze({
			revision: this.geoRevision,
			loadRevision: this.loadRevision,
			layers: Object.freeze(layers),
			reports: Object.freeze(layers.flatMap((layer) => layer.reports)),
			loads,
			ports: this.ports
		});
		return this.last;
	}

	private resetWorld(u: SkywayUpstream): void {
		this.upstream = u;
		this.entries.clear();
		this.ports = Object.freeze([...u.city.ports, ...u.pathPlan.ports]);
		this.world = {
			clearance: createClearanceWorld(u.city.units, u.surface, u.pathPlan, u.halfWorld, u.space),
			portByKey: new Map(this.ports.map((port) => [port.key, port])),
			unitByKey: new Map(u.city.units.map((unit) => [unit.key, unit]))
		};
	}

	private evaluate(specs: readonly SkywayLayerSpec[]): {
		layers: SkywayLayerPlan[];
		changed: boolean;
	} {
		if (!this.world || !this.upstream) return { layers: [], changed: false };
		const reservations = new SkywayReservations();
		const nextEntries = new Map<object, LayerCacheEntry>();
		const layers: SkywayLayerPlan[] = [];
		let changed = specs.length !== this.entries.size;
		for (const spec of specs) {
			const priorDigest = reservations.digest();
			const hit = this.entries.get(spec.owner);
			if (hit && canReuse(hit, spec, priorDigest)) {
				layers.push(hit.layer);
				nextEntries.set(spec.owner, hit);
				reservations.copyFrom(hit.after);
				continue;
			}
			const layer = buildSkywayLayer(
				this.world,
				this.upstream,
				spec,
				(hit?.layer.revision ?? 0) + 1,
				reservations
			);
			layers.push(layer);
			nextEntries.set(spec.owner, {
				key: spec.key,
				inputs: spec.inputs,
				priorDigest,
				layer,
				after: reservations.clone()
			});
			changed = true;
		}
		this.entries = nextEntries;
		return { layers, changed };
	}
}

function canReuse(hit: LayerCacheEntry, spec: SkywayLayerSpec, priorDigest: string): boolean {
	return (
		hit.key === spec.key &&
		hit.priorDigest === priorDigest &&
		sameGeometryInputs(hit.inputs, spec.inputs)
	);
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
