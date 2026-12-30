/** Derives the spring of every tree branch from its curve, once per plan. */

import { CubicBezierCurve3 } from 'three/src/extras/curves/CubicBezierCurve3.js';
import { clamp } from 'three/src/math/MathUtils.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { packRows } from '../contracts/pack-rows.ts';
import {
	BRANCH_CURVE_STRIDE,
	BRANCH_META,
	BRANCH_META_STRIDE,
	type TreePlan
} from '../growers/tree/tree-types.ts';

/** Floats per branch in the packed springs. */
export const BRANCH_SPRING_STRIDE = 12;

/** Spring behavior of trunks, limbs and twigs. */
const BY_DEPTH = [
	{ frequency: 2.7, damping: 0.52, compliance: 0.55, maxBend: 0.06 },
	{ frequency: 3.4, damping: 0.42, compliance: 2.25, maxBend: 0.18 },
	{ frequency: 4.7, damping: 0.36, compliance: 4.8, maxBend: 0.28 }
] as const;
/** Curve station that samples the wind. */
const WIND_STATION = 0.55;

/**
 * Packs per branch: wind sample point and phase in radians, unit chord and squared frequency, then
 * drag, wind compliance, largest tip deflection in meters and the bend weight on the parent.
 */
export function packBranchSprings(plan: TreePlan): Float32Array {
	const indices = Array.from(plan.parents, (_, i) => i);
	return packRows(indices, BRANCH_SPRING_STRIDE, (i) => springRow(plan, i));
}

/** Share in [0, 1] of the tip deflection at a curve station, as in a beam fixed at one end. */
export function bendWeight(station: number): number {
	const t = clamp(station, 0, 1);
	return t * t * (1.5 - 0.5 * t);
}

function springRow({ curves, meta, parents, parentStations }: TreePlan, index: number): number[] {
	const row = index * BRANCH_META_STRIDE;
	const length = meta[row + BRANCH_META.length];
	const spring = BY_DEPTH[meta[row + BRANCH_META.depth]];
	const curve = curveOf(curves, index);
	const chord = new Vector3().subVectors(curve.v3, curve.v0).normalize();
	// Thick, short branches sway faster than slender ones.
	const baseRadius = curves[index * BRANCH_CURVE_STRIDE + 3];
	const slenderness = clamp(0.92 + (baseRadius / Math.max(0.4, length)) * 6, 0.7, 1.45);
	const frequency = spring.frequency * slenderness;
	return [
		...[...curve.getPoint(WIND_STATION), meta[row + BRANCH_META.phase] * Math.PI * 2],
		...[...chord, frequency * frequency],
		...[2 * spring.damping * frequency, spring.compliance, length * spring.maxBend],
		parents[index] < 0 ? 0 : bendWeight(parentStations[index])
	];
}

function curveOf(curves: Float32Array, index: number): CubicBezierCurve3 {
	const at = index * BRANCH_CURVE_STRIDE;
	const [start, first, second, end] = [0, 4, 8, 12].map((row) =>
		new Vector3().fromArray(curves, at + row)
	);
	return new CubicBezierCurve3(start, first, second, end);
}
