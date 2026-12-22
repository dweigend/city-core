/** Indexes the buildings, open streets, terrain and ceiling that elevated decks must clear. */

import type { BuildingTier, CityUnit } from '../city/massing.ts';
import type { PathPlan } from '../paths/path-plan.ts';
import type { Port } from '../ports.ts';
import type { Space } from '../space/space.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { buildStreetStrip, type StreetStrip } from './clearance-geometry.ts';
import { FootprintIndex } from './footprint-index.ts';

/**
 * Immutable spatial environment shared across all clearance checks in one Skyways sync.
 * Outside the library this is an opaque handle: its fields may change without notice.
 */
export interface ClearanceWorld {
	readonly surface: TerrainSurface;
	readonly halfWorld: number;
	readonly tiers: FootprintIndex<UnitTier>;
	readonly streets: FootprintIndex<StreetStrip>;
	readonly space?: Space;
}

/** One building tier with the unit key that callers may ignore. */
interface UnitTier {
	readonly unit: string;
	readonly tier: BuildingTier;
}

/** Lookup maps shared across all sibling layers during one planning pass. */
export interface SkywayWorldIndex {
	readonly clearance: ClearanceWorld;
	readonly portByKey: ReadonlyMap<string, Port>;
	/** Facade, terrace and roof ports per building; excludes cores and ground ports. */
	readonly docksByUnit: ReadonlyMap<string, readonly Port[]>;
	readonly unitByKey: ReadonlyMap<string, CityUnit>;
}

/** Builds the shared ClearanceWorld from sibling City, Terrain, Paths, and optional Space. */
export function createClearanceWorld(
	units: readonly CityUnit[],
	surface: TerrainSurface,
	pathPlan: PathPlan,
	halfWorld: number,
	space?: Space
): ClearanceWorld {
	const tiers = new FootprintIndex<UnitTier>();
	for (const unit of units) {
		for (const tier of unit.tiers) tiers.insert({ unit: unit.key, tier }, tier);
	}
	const streets = new FootprintIndex<StreetStrip>();
	for (const edge of pathPlan.network.edges) {
		if (!edge.open || edge.rank === 'bridge' || edge.from.land < 0) continue;
		const w = pathPlan.widths[edge.index];
		const strip = buildStreetStrip(edge.from.point, edge.to.point, w.left, w.right, surface);
		if (strip) streets.insert(strip, strip);
	}
	return Object.freeze({ surface, halfWorld, tiers, streets, space });
}

/** Groups the ports that a deck can dock to by building. */
export function indexDocks(ports: readonly Port[]): ReadonlyMap<string, readonly Port[]> {
	const docks = new Map<string, Port[]>();
	for (const port of ports) {
		if (port.kind === 'core' || port.kind === 'ground') continue;
		const known = docks.get(port.unit);
		if (known) known.push(port);
		else docks.set(port.unit, [port]);
	}
	return docks;
}
