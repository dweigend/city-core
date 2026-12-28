/** Repeats one inset cassette on the bay and storey lattice of a wall. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { insetCell, signedArea } from '../../facade/convex-cell.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { PatternChart, PatternDesign, WallPattern } from './pattern-types.ts';

/** Cassettes across one bay. */
const COLUMNS = 2;
/** Narrowest half rib in meters. */
const MIN_RIB = 0.08;
/** Corner cut of the funnel as a share of the shorter side. */
const FUNNEL_CUT = 0.28;
/** Segments of each capsule end per LOD. */
const CAPSULE_STEPS = [5, 3, 2] as const;
const BISECTIONS = 24;

/**
 * Cassettes of the authored pattern: `funnel` is an octagon, `capsule` a stadium of double height and
 * any other pattern a rectangle. `merge` joins that many cassettes in both directions into one.
 */
export function cassettePattern(merge: number): WallPattern {
	return (chart, design) => {
		const { periodic, width, left, right, low, high, datum } = chart;
		const [start, end] = periodic ? [0, width] : [left, right];
		const bays = Math.max(1, Math.round((end - start) / design.bay));
		const columns = Math.max(1, Math.round((bays * COLUMNS) / merge));
		const step = (end - start) / columns;
		const rise = (rowsPerStorey(design) * chart.floor * design.order * merge) / 2;
		const cassette = insetToArea(outline(step, rise, design, chart), step * rise, design.solid);
		// A cassette belongs to the field that holds its center; its cut remainder stays concrete.
		const first = Math.ceil((low - datum) / rise - 0.5);
		const last = Math.floor((high - datum) / rise - 0.5);
		return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
			const y = datum + (first + i + 0.5) * rise;
			return Array.from({ length: columns }, (_, j) => {
				const x = start + (j + 0.5) * step;
				return cassette.map((corner) => new Vector2(corner.x + x, corner.y + y));
			});
		}).flat();
	};
}

/** Half storeys that one row of cassettes covers. */
function rowsPerStorey({ pattern }: PatternDesign): number {
	return pattern === 'capsule' ? 2 : 1;
}

/** Convex outline around the origin that fills one lattice cell. */
function outline(
	width: number,
	height: number,
	{ pattern }: PatternDesign,
	{ lod }: PatternChart
): Vector2[] {
	const x = width / 2;
	const y = height / 2;
	if (pattern === 'capsule') return capsule(x, y, lod);
	const cut = pattern === 'funnel' ? Math.min(width, height) * FUNNEL_CUT : 0;
	const quarter = cut ? [new Vector2(x, y - cut), new Vector2(x - cut, y)] : [new Vector2(x, y)];
	const mirrored = quarter.map((point) => new Vector2(-point.x, point.y)).reverse();
	const upper = [...quarter, ...mirrored];
	return [...upper, ...upper.map((point) => point.clone().negate())];
}

/** Stadium whose round ends lie on the longer axis. */
function capsule(x: number, y: number, lod: FacadeLod): Vector2[] {
	const radius = Math.min(x, y);
	const steps = CAPSULE_STEPS[lod];
	const upright = y >= x;
	return Array.from({ length: 2 * (steps + 1) }, (_, i) => {
		const end = i <= steps ? 1 : -1;
		const turn = i <= steps ? i : i - 1;
		const angle = (Math.PI * turn) / steps - (upright ? 0 : Math.PI / 2);
		return new Vector2(
			radius * Math.cos(angle) + (upright ? 0 : end * (x - radius)),
			radius * Math.sin(angle) + (upright ? end * (y - radius) : 0)
		);
	});
}

/** Insets a cell until its open share of the lattice cell falls to `1 - solid`. */
function insetToArea(cell: readonly Vector2[], area: number, solid: number): Vector2[] {
	const open = area * (1 - solid);
	let near = MIN_RIB;
	let far = Math.sqrt(area) / 2;
	for (let i = 0; i < BISECTIONS; i++) {
		const middle = (near + far) / 2;
		if (signedArea(insetCell(cell, middle)) > open) near = middle;
		else far = middle;
	}
	return insetCell(cell, near);
}
