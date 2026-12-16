/** Converts oriented street widths into setbacks along one Grid cell's actual boundary. */

import type { Point } from '../grid/planar-geometry.ts';
import type { Design, PathPlan } from './path-plan.ts';

/** Local half-planes and extra shoreline points needed to inset a cell. */
export interface Reservations {
	/** Frontage setback and corner cut in meters, in ring order. */
	readonly offsets: Float64Array;
	readonly radii: readonly number[];
	/** Bank survey points and minimum inland reservation in meters. */
	readonly bank: readonly Point[];
	readonly quay: number;
}

const cornerShare = 0.25;

/** Shares a cut across split fronts and protects the complete ramp at each landing. */
export function reservations(design: Design, plan: PathPlan, cell: number): Reservations {
	const { mesh, spans } = design.routes.source;
	const first = mesh.cellStart[cell];
	const last = mesh.cellStart[cell + 1];
	const offsets = new Float64Array(last - first);
	const limit = spans[cell] * cornerShare;
	const radii = Array.from(mesh.cellVertex.subarray(first, last), (index) => {
		const node = plan.network.nodes[index];
		return node.landing ? node.radius : Math.min(limit, node.radius);
	});
	const bank: Point[] = [];
	let quay = 0;
	for (const edge of plan.fronts[cell]) {
		const left = edge.cell === cell;
		const side = left ? edge.side : edge.twin;
		const width = plan.widths[edge.index];
		const setback = left ? width.left : width.right;
		if (side >= 0) offsets[side - first] = Math.max(offsets[side - first], setback);
		const { from, to } = edge;
		if (edge.rank !== 'quay' || (side >= 0 && !from.landing && !to.landing)) continue;
		bank.push(from.point, to.point);
		quay = Math.max(quay, setback, from.landing ? from.radius : 0, to.landing ? to.radius : 0);
	}
	return { offsets, radii, bank, quay };
}
