/** Shared thermal envelope, structural supports and registration for systems G08–G16 and G18. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { applyGradient, evalEcoField } from '../core/eco-field.ts';
import {
	type BaySpan,
	bayBorders,
	clamp,
	divideBays,
	type EcoBuilders,
	type EcoContext,
	type EcoSystemBuilder,
	type EcoTier,
	type EcoWall,
	fanned
} from '../core/eco-layout.ts';
import { buildThermalWall } from '../core/eco-shell.ts';
import { type WallSurfaces, wallSurfaces } from '../core/eco-surface.ts';
import { type EcoTopology, resolveTopology } from '../eco-params.ts';
import { buildAlgaePbr } from './algae-pbr.ts';
import { buildAuxeticSkin } from './auxetic-skin.ts';
import { buildBipvSawtooth } from './bipv-sawtooth.ts';
import { buildCableTrellis } from './cable-trellis.ts';
import { buildCellularShell } from './cellular-shell.ts';
import { buildChaliceTerrace } from './chalice-terrace.ts';
import { buildCohabitation } from './cohabitation.ts';
import { buildDiagridExo } from './diagrid-exo.ts';
import { buildKineticIris } from './kinetic-iris.ts';
import { buildPleatedDiagrid } from './pleated-diagrid.ts';

/** One dressed wall with local measurements and its continuous field. */
export interface Skin extends WallSurfaces {
	/** Shared mesh streams and level of detail for facade organs. */
	readonly context: EcoContext;
	/** Tier that owns the wall. */
	readonly tier: EcoTier;
	/** Linear chart of the dressed face. */
	readonly wall: EcoWall;
	/** Resolved inputs shared by all walls. */
	readonly params: EcoContext['params'];
	/** Topology after resolving the automatic choice. */
	readonly pattern: EcoTopology;
	/** Horizontal spans in wall meters. */
	readonly bays: readonly BaySpan[];
	/** Thermal plane in meters, negative behind the wall. */
	readonly back: number;
	/** Normalized field at a point in wall meters. */
	readonly field: (x: number, y: number) => number;
	/** Local activity after the field gradient, from zero to one. */
	readonly actuation: (x: number, y: number) => number;
}

/** Sloping screens use a zigzag. Uprights retain a fraction of the full projection. */
const SILHOUETTES: Record<EcoTopology, { segments: number } | { reach: number }> = {
	triangle: { segments: 1 },
	cross: { segments: 2 },
	diamond: { segments: 3 },
	serpentine: { segments: 4 },
	hex: { reach: 0.6 },
	waffle: { reach: 0.7 },
	vertical: { reach: 1 },
	voronoi: { reach: 0.48 },
	lens: { reach: 0.85 },
	ovoid: { reach: 0.4 },
	arch: { reach: 0.5 }
};

type DressWall = (skin: Skin) => void;

/** Each system owns the full facade zone between base and crown. */
export const ENVELOPE_BUILDERS = Object.freeze({
	cohabitation: envelope(buildCohabitation),
	'cable-trellis': envelope(buildCableTrellis),
	'bipv-sawtooth': envelope(buildBipvSawtooth),
	'algae-pbr': envelope(buildAlgaePbr),
	'kinetic-iris': envelope(buildKineticIris),
	'auxetic-skin': envelope(buildAuxeticSkin),
	'cellular-shell': envelope(buildCellularShell),
	'diagrid-exo': envelope(buildDiagridExo),
	'pleated-diagrid': envelope(buildPleatedDiagrid),
	'chalice-terrace': envelope(buildChaliceTerrace)
} satisfies EcoBuilders);

function envelope(dress: DressWall): EcoSystemBuilder {
	return (context, tier) => {
		const { params, lod } = context;
		const { system, depth } = params;
		const pattern = resolveTopology(params);
		const thermal = backdropContext(context, pattern);
		const retreat = system === 'diagrid-exo' ? clamp(depth * 0.75, 0.5, 1.8) : depth * 0.26;
		const inset = Math.min(retreat, tier.inReach * 0.5);
		const solid = system === 'cohabitation' ? Math.max(0.6, params.solid) : params.solid;
		const zone = { y0: tier.facadeY0, y1: tier.height, inset, storeys: tier.facadeStoreys, solid };
		for (const source of tier.dressed) {
			// One linear chart per face keeps diagonal members straight between their nodes.
			const wall = fanned(source);
			buildThermalWall(thermal, tier, wall, zone);
			const skin = wallSkin(context, tier, wall, pattern, -inset);
			if (lod === 2) buildSilhouette(skin);
			else dress(skin);
		}
	};
}

function wallSkin(
	context: EcoContext,
	tier: EcoTier,
	wall: EcoWall,
	pattern: EcoTopology,
	back: number
): Skin {
	const { params } = context;
	const field = (x: number, y: number) => evalEcoField(params.field, tier, wall, x, y);
	return {
		...wallSurfaces(context, wall),
		context,
		tier,
		wall,
		params,
		pattern,
		back,
		field,
		bays: divideBays(wall, params.bay),
		actuation: (x, y) => applyGradient(params.activity, params.gradient, field(x, y))
	};
}

/** Behind a second facade omit the mullions up close and use procedural windows at LOD 1. */
function backdropContext(context: EcoContext, pattern: EcoTopology): EcoContext {
	const { system } = context.params;
	const screened =
		system === 'pleated-diagrid' ||
		system === 'chalice-terrace' ||
		(system === 'diagrid-exo' && pattern === 'waffle');
	if (!screened) return context;
	return { ...context, lod: context.lod === 0 ? 1 : 2 };
}

/** A continuous eave and a sparse outline of the outer screen at distance. */
function buildSilhouette({ opaque, wall, tier, params, pattern, bays, back }: Skin): void {
	const { height, facadeY0 } = tier;
	const z = params.depth;
	opaque.paint(0.5, 0.15, 0.88);
	const role = params.system === 'diagrid-exo' ? MaterialRole.timber : MaterialRole.trim;
	opaque.wallBox(role, { x0: 0, x1: wall.width, y0: height - 0.18, y1: height, z0: back, z1: z });
	const half = 0.04 + params.solid * 0.08;
	const profile = SILHOUETTES[pattern];
	if ('segments' in profile) {
		const count = profile.segments;
		const path = Array.from({ length: count + 1 }, (_, i): [number, number] => [
			half * 2 + ((wall.width - 4 * half) * i) / count,
			i % 2 === 0 ? facadeY0 : height - 0.12
		]);
		opaque.rib(role, path, { half, back: z - half * 2, front: z });
		return;
	}
	const reach = profile.reach * z;
	for (const x of bayBorders(bays)) {
		opaque.wallBox(role, {
			x0: x - half,
			x1: x + half,
			y0: facadeY0,
			y1: height,
			z0: reach - 2 * half,
			z1: reach
		});
	}
}
