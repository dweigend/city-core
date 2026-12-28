/** Estimates the mesh share of planned apertures and fits their glazing detail to a budget. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { signedArea } from '../../facade/convex-cell.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import { type AperturePane, aperturePane } from './aperture-pane.ts';
import type { FoldBounds } from './brutalist-frame.ts';
import type { MeshLimits } from './brutalist-limits.ts';

type GlazingFit = readonly [detail: number, stride: number, cap: number];

/** Glazing detail, mullion stride (detail 0) and hole cap, from the richest fit down, per LOD. */
const FITS = [
	[
		[0, 1, Infinity],
		[0, 2, Infinity],
		[1, 1, Infinity],
		[1, 1, 400]
	],
	[Infinity, 450, 300, 150].map((cap) => [1, 1, cap] as const),
	[64, 52, 42, 32, 22, 12, 6, 0].map((cap) => [2, 1, cap] as const)
] as const;
/** Distant fits of hooded panes, which stand far enough out to show the storeys in their glass. */
const HOODED_FITS = FITS[2].map(([, stride, cap]) => [1, stride, cap] as const);
/** Hole caps at LOD 1 for walls that overfill every fit above; LOD 2 would drop their slab bands. */
const SPARE_CAPS = [96, 72, 48, 24, 12] as const;
/** The same caps down to a blank wall, for meshes that are built and measured. */
export const MEASURED_CAPS = [...SPARE_CAPS, 8, 4, 0] as const;
/** Vertices and triangles reserved for each glazed ground bay per LOD. */
const GROUND_BAY = [150, 80, 0] as const;
/** Vertices and triangles that every facet writes at least around its holes. */
const LEAST_FACET = [20, 10] as const;
const GOLDEN = (Math.sqrt(5) - 1) / 2;

/** Holes of one planar panel with their common seat depth in meters. */
export interface ApertureField {
	readonly holes: readonly Vector2[][];
	readonly depth: number;
	/** Whether a hole ends in a concrete back instead of glass. */
	readonly blind: boolean;
	/** Mullion spacing in meters; `Infinity` leaves the panes undivided. */
	readonly mullion?: number;
	/** Crosses finer mullions with transoms. */
	readonly lattice?: boolean;
	/** Funnel share of the reveals, [0, 1.5]. */
	readonly splay: number;
	/** Rise in meters of the hoods in front of the panel, zero for none. */
	readonly hood: number;
}

/** Panes planned for the holes that fit the budget. */
export interface FittedField extends ApertureField {
	readonly panes: readonly AperturePane[];
}

/** Vertex and triangle estimate of all panes, their reveals and the front face around them. */
export function apertureCost(
	panes: readonly AperturePane[],
	reduced: boolean
): { vertices: number; triangles: number } {
	const edges = panes.reduce((sum, { rim }) => sum + rim.length, 0);
	const bevel = panes.reduce((sum, { rim, bevel }) => sum + (bevel ? rim.length : 0), 0);
	const facets = panes.reduce((sum, { rim, hood }) => sum + (hood ? rim.length : 0), 0);
	const cuts = panes.flatMap((pane) => pane.cuts).reduce((sum, edge) => sum + edge.length, 0);
	const tiles = panes.flatMap((pane) => pane.tiles);
	const tileVertices = tiles.reduce((sum, { ring }) => sum + ring.length, 0);
	// Allow extra panel stations when Earcut skips a collinear point.
	const front = reduced ? edges + 2 * panes.length : 2 * edges;
	const reveals = reduced ? 2 * (edges + panes.length) : 6 * edges + 4 * bevel;
	return {
		vertices: front + 4 * (edges + bevel + facets) + cuts + tileVertices,
		triangles: edges + reveals + 2 * facets + cuts + tileVertices - 2 * tiles.length
	};
}

/** Fields with their planned panes and the vertex estimate of the whole shell. */
interface FittedApertures<Field> {
	readonly plans: readonly (Field & FittedField)[];
	readonly vertices: number;
	/** Whether every hole kept the full detail of its LOD. */
	readonly complete: boolean;
	/** Plans the same fields again with at most `cap` holes, for a mesh that turns out too large. */
	readonly thinned: (cap: number) => FittedApertures<Field>;
}

/** Size of the shell around the apertures. */
interface ShellSize {
	readonly facets: number;
	readonly bays: number;
}

/**
 * Plans panes at the richest glazing that fits, dropping the smallest holes before any module changes.
 * With `strict` it only tries fits that keep every hole at full detail.
 */
export function fitApertures<Field extends ApertureField>(
	fields: readonly Field[],
	bounds: FoldBounds,
	shell: ShellSize,
	limits: MeshLimits,
	lod: FacadeLod,
	strict = false
): FittedApertures<Field> {
	const count = fields.reduce((sum, { holes }) => sum + holes.length, 0);
	const planned = (fit: GlazingFit) => {
		const plans = plannedFields(fields, bounds, fit);
		return { plans, ...shellCost(plans, shell, limits, lod), complete: false, thinned };
	};
	const thinned = (cap: number): FittedApertures<Field> => planned([1, 1, cap]);
	let fitted: FittedApertures<Field> = { plans: [], vertices: 0, complete: false, thinned };
	let crowded = false;
	for (const fit of glazingFits(fields, lod)) {
		const [detail, , cap] = fit;
		const full = detail <= lod && count <= cap;
		if (strict && !full) continue;
		const { fits, overfull, ...plan } = planned(fit);
		fitted = { ...plan, complete: fits && full };
		if (fits) return fitted;
		crowded = overfull;
	}
	if (strict || lod !== 1 || !crowded) return fitted;
	// Fewer holes than facets would leave most chords of a drum blank.
	for (const cap of SPARE_CAPS.filter((cap) => cap >= shell.facets)) {
		const { fits, overfull: _, ...plan } = planned([1, 1, cap]);
		if (fits) return plan;
	}
	return fitted;
}

function glazingFits(fields: readonly ApertureField[], lod: FacadeLod): readonly GlazingFit[] {
	const hooded = lod === 2 && fields.some(({ hood }) => hood > 0);
	return hooded ? HOODED_FITS : FITS[lod];
}

function plannedFields<Field extends ApertureField>(
	fields: readonly Field[],
	{ floor, datum }: FoldBounds,
	[detail, stride, cap]: GlazingFit
): (Field & FittedField)[] {
	return largestHoles(fields, cap).map((field) => {
		const { holes: _, ...seat } = field;
		const grid = { ...seat, detail, floor, datum, stride, mitred: true };
		return { ...field, panes: field.holes.map((hole) => aperturePane(hole, grid)) };
	});
}

/**
 * Compares the whole shell with its limits. The estimate reserves a glazed ground storey, so a mesh
 * may still fit without `fits`; an `overfull` one exceeds the limits with any ground storey.
 */
function shellCost(
	plans: readonly FittedField[],
	{ facets, bays }: ShellSize,
	[vertexCap, triangleCap]: MeshLimits,
	lod: FacadeLod
): { readonly vertices: number; readonly fits: boolean; readonly overfull: boolean } {
	const panes = plans.flatMap((plan) => plan.panes);
	const cost = apertureCost(panes, lod > 0);
	const ground = bays * GROUND_BAY[lod];
	// A field behind hoods ends in a sloped ledge at its foot and at its head.
	const ledges = plans.some(({ hood }) => hood > 0) ? 2 * facets : 0;
	const vertices = 200 + 38 * facets + 4 * ledges + ground + cost.vertices;
	const triangles = 180 + 23 * facets + 2 * ledges + ground + cost.triangles;
	const leastVertices = cost.vertices - 2 * panes.length + LEAST_FACET[0] * facets + 4 * ledges;
	const leastTriangles = cost.triangles + LEAST_FACET[1] * facets + 2 * ledges;
	return {
		vertices,
		fits: vertices <= vertexCap && triangles <= triangleCap,
		overfull: leastVertices > vertexCap || leastTriangles > triangleCap
	};
}

/** Keeps the largest holes of each field in proportion; equal ones thin out evenly over the wall. */
function largestHoles<Field extends ApertureField>(fields: readonly Field[], cap: number): Field[] {
	const total = fields.reduce((sum, { holes }) => sum + holes.length, 0);
	if (total <= cap) return fields.slice();
	return fields.map((field) => {
		const ranked = field.holes.map((hole, i) => ({
			hole,
			size: Math.round(signedArea(hole) * 100),
			tie: (i * GOLDEN) % 1
		}));
		ranked.sort((a, b) => b.size - a.size || a.tie - b.tie);
		const share = Math.floor((cap * ranked.length) / total);
		return { ...field, holes: ranked.slice(0, share).map(({ hole }) => hole) };
	});
}
