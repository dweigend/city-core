/**
 * Assembles an Envelope from thermal caps, base, system facade and crown.
 *
 * Every tier divides into zones with one owner each, in tier-local meters:
 * - `[0, tier.facadeY0]`: `buildEcoBase()`; upper tiers start at `0` without a base.
 * - `[tier.facadeY0, tier.height]`: the system builder. It closes every dressed wall over the full
 *   zone, usually with `buildThermalWall()`, and adds closed solids in front of or behind it.
 * - above `tier.height`: `buildEcoCrown()`.
 *
 * `matMeta` channels of every vertex, shared with the shader:
 * - `x`: `MaterialRole` integer `0..10`.
 * - `y`: element drift or stable ID in `[0, 1]`: subtle variation, pod and trough color split, and
 *   the lit hash of windows.
 * - `z`: organ phase in `[0, 1]`; its meaning depends on stream and role.
 *   - Opaque, any role: `0..0.35` standard. `distant` cells store `0.35 * solid`.
 *   - Opaque `timber`: `0.42..0.58` woven bamboo basketry; never terracotta.
 *   - Other opaque roles: `0.40..0.60` terracotta and ceramic masonry.
 *   - Opaque `accent` and `roof`: `0.65..0.82` planter soil and moss.
 *   - Opaque `metal` and `accent`: `0.83..0.87` perforated expanded metal or mesh, `0.86` nominal;
 *     `y >= 0.5` tints it warm yellow or brass. Plain `metal` frames of photovoltaic modules use
 *     `0.95..1`.
 *   - Opaque `spandrel`: `0.85..1` photovoltaic module.
 *   - Opaque `trim` and `door`: `0.85..1` translucent sail and ETFE cushion.
 *   - Glass, role `glass`: `0..0.75` architectural glazing, `0.78..0.87` greenhouse and ETFE
 *     membrane, `0.88..1` algae reactor with the culture density `(z - 0.88) / 0.12`.
 *   - Glass, role `accent`: `0.88..1` geodesic bio-bubble with `fillLevel = (z - 0.88) / 0.12`. No
 *     other `accent` face may use this range, because instanced draws merge both streams.
 * - `w`: baked relief occlusion or sky visibility in `[0, 1]`.
 *
 * UVs are wall-local meters `(x, y)`, with three exceptions:
 * - `distant` cells: `uv.x` counts bays and `uv.y` storeys, one unit per cell.
 * - Woven bamboo tubes (`bamboo-tubes`): unrolled circumferential and axial meters.
 * - Bio-bubbles: `uv.x` runs around the sphere or neck in meters, `uv.y` from the bottom (`0`) to the
 *   top (`1`) of the sphere. Culture fills `uv.y < fillLevel`; above lies the empty ETFE lattice.
 */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { buildEcoBase } from './core/eco-base.ts';
import { buildEcoCrown } from './core/eco-crown.ts';
import {
	type BuildCounters,
	divideBays,
	type EcoContext,
	type EcoSystemBuilder,
	type EcoTier,
	planEcoTiers
} from './core/eco-layout.ts';
import { EcoMeshWriter } from './core/eco-mesh-writer.ts';
import { buildTierCaps } from './core/eco-shell.ts';
import type { EcoParams, EcoSystem } from './eco-params.ts';
import { ENVELOPE_BUILDERS } from './systems/envelope-builders.ts';
import { STRUCTURE_BUILDERS } from './systems/structure-builders.ts';

/** All registered system builders. */
const builders: Readonly<Record<EcoSystem, EcoSystemBuilder>> = Object.freeze({
	...STRUCTURE_BUILDERS,
	...ENVELOPE_BUILDERS
});

/** Builds the opaque and glass streams of one Envelope. */
export function buildEco(envelope: Envelope, params: EcoParams, lod: FacadeLod): FacadeMesh {
	const opaque = new EcoMeshWriter();
	const glass = new EcoMeshWriter(2048);
	const counters: BuildCounters = { walls: 0, bays: 0, floors: 0, openings: 0 };
	const design = baseDesign(envelope, params);
	const context: EcoContext = { opaque, glass, params: design, lod, counters };
	const buildSystem = builders[params.system];
	for (const tier of planEcoTiers(envelope, design)) {
		countTier(context, tier);
		buildTierCaps(context, tier);
		buildEcoBase(context, tier);
		buildSystem(context, tier);
		buildEcoCrown(context, tier);
	}
	const streams = { opaque: opaque.finish(), glass: glass.finish() };
	const vertices = streams.opaque.vertexCount + streams.glass.vertexCount;
	const triangles = streams.opaque.triangleCount + streams.glass.triangleCount;
	return { ...streams, stats: { ...counters, vertices, triangles } };
}

/** Steps and banks need ground to stand on, so a joint below the building leaves a plain socle. */
function baseDesign({ baseRole }: Envelope, params: EcoParams): EcoParams {
	const isBank = params.base === 'terrace' || params.base === 'earthberm';
	return baseRole === 'joint' && isBank ? { ...params, base: 'plinth' } : params;
}

function countTier({ counters, params }: EcoContext, { dressed, storeys }: EcoTier): void {
	const bays = dressed.flatMap((wall) => divideBays(wall, params.bay));
	counters.walls += dressed.length;
	counters.floors += dressed.length * storeys.length;
	counters.bays += bays.filter(({ isOwned }) => isOwned).length;
}
