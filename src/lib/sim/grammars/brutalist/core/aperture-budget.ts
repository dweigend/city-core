/** Estimates the mesh share of planned apertures and fits their glazing detail to a budget. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import type { FacadeLod } from '../../facade/facade-types.ts';
import { type AperturePane, aperturePane } from './aperture-panel.ts';
import type { FoldBounds } from './brutalist-frame.ts';
import type { MeshLimits } from './brutalist-limits.ts';
import { signedArea } from './convex-cell.ts';

/** Glazing detail, mullion stride (detail 0) and hole cap, from the richest fit down, per LOD. */
const FITS = [
	[
		[0, 1, Infinity],
		[0, 2, Infinity],
		[1, 1, Infinity],
		[1, 1, 400]
	],
	[
		[1, 1, Infinity],
		[1, 1, 450],
		[1, 1, 300],
		[1, 1, 150]
	],
	[64, 52, 42, 32, 22, 12, 6, 0].map((cap) => [2, 1, cap] as const)
] as const;
/** Vertices and triangles reserved for each glazed ground bay per LOD. */
const GROUND_BAY = [150, 80, 0] as const;
const GOLDEN = (Math.sqrt(5) - 1) / 2;

/** Holes of one planar panel with their common seat depth in meters. */
export interface ApertureField {
	readonly holes: readonly Vector2[][];
	readonly depth: number;
	/** Whether a hole ends in a concrete back instead of glass. */
	readonly blind: boolean;
	/** Mullion spacing in meters; `Infinity` leaves the panes undivided. */
	readonly mullion?: number;
	/** Funnel share of the reveals, [0, 1]. */
	readonly splay: number;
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
	const cuts = panes.flatMap((pane) => pane.cuts).reduce((sum, edge) => sum + edge.length, 0);
	const tiles = panes.flatMap((pane) => pane.tiles);
	const tileVertices = tiles.reduce((sum, { ring }) => sum + ring.length, 0);
	// Allow extra panel stations when Earcut skips a collinear point.
	const front = reduced ? edges + 2 * panes.length : 2 * edges;
	const reveals = reduced ? 2 * (edges + panes.length) : 6 * edges + 4 * bevel;
	return {
		vertices: front + 4 * (edges + bevel) + cuts + tileVertices,
		triangles: edges + reveals + cuts + tileVertices - 2 * tiles.length
	};
}

/** Fields with their planned panes and the vertex estimate of the whole shell. */
interface FittedApertures<Field> {
	readonly plans: readonly (Field & FittedField)[];
	readonly vertices: number;
	/** Whether every hole kept the full detail of its LOD. */
	readonly complete: boolean;
}

/**
 * Plans panes at the richest glazing that fits, dropping the smallest holes before any module changes.
 * With `strict` it only tries fits that keep every hole at full detail.
 */
export function fitApertures<Field extends ApertureField>(
	fields: readonly Field[],
	{ floor, datum }: FoldBounds,
	shell: { readonly facets: number; readonly bays: number },
	[vertexCap, triangleCap]: MeshLimits,
	lod: FacadeLod,
	strict = false
): FittedApertures<Field> {
	const count = fields.reduce((sum, { holes }) => sum + holes.length, 0);
	const ground = shell.bays * GROUND_BAY[lod];
	let fitted: FittedApertures<Field> = { plans: [], vertices: 0, complete: false };
	for (const [detail, stride, cap] of FITS[lod]) {
		const full = detail === lod && count <= cap;
		if (strict && !full) continue;
		const plans = largestHoles(fields, cap).map((field) => {
			const { depth, mullion, blind, splay } = field;
			const grid = { depth, mullion, blind, splay, detail, floor, datum, stride, mitred: true };
			const panes = field.holes.map((hole) => aperturePane(hole, grid));
			return { ...field, panes };
		});
		const panes = plans.flatMap((plan) => plan.panes);
		const cost = apertureCost(panes, lod > 0);
		const vertices = 200 + 38 * shell.facets + ground + cost.vertices;
		const triangles = 180 + 23 * shell.facets + ground + cost.triangles;
		const fits = vertices <= vertexCap && triangles <= triangleCap;
		fitted = { plans, vertices, complete: fits && full };
		if (fits) break;
	}
	return fitted;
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
