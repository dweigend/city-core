/** Builds RGBA8 mask triangles in the offscreen camera's X, −Z plane at structural cadence. */

import { ShapeUtils, Vector2 } from 'three/webgpu';
import { distance, dot, type Point, type Ring } from '../sim/grid/planar-geometry.ts';
import { type BridgeSection, offset } from '../sim/paths/bridge-axis.ts';
import type { Bridgehead } from '../sim/paths/bridge-seats.ts';
import { normal } from '../sim/paths/planar-axis.ts';
import { across } from '../sim/paths/street-graph.ts';
import { sampleGround } from '../sim/terrain/waterline.ts';
import type { FlowView } from './flow-view.ts';
import { ink } from './ribbon-selection.ts';
import type { Triangles } from './triangle-batch.ts';

const surfaceCode = { built: ink.stone, plaza: ink.plaza, paved: ink.stone, open: 0 };
const railOverlap = 0.25;

/** A CPU record of mask vertices. TriangleBatch owns the GPU buffers. */
export class Paint implements Triangles {
	readonly positions: number[] = [];
	readonly paint: number[] = [];

	/** Encodes color class, flow, tread direction and cell coverage. */
	vertex([x, z]: Point, code: number, flow: number): void {
		this.positions.push(x, -z, 0);
		this.paint.push(0xff000000 | code | (Math.round(flow * 255) << 8));
	}

	/** Fills a curved corner from its center toward an ordered sequence of boundary points. */
	fan(origin: Point, path: Ring, code: number, flow: number): void {
		for (let i = 1; i < path.length; i++) {
			this.vertex(origin, code, flow);
			this.vertex(path[i - 1], code, flow);
			this.vertex(path[i], code, flow);
		}
	}

	/** Clears a triangle inside the cell mask. */
	erase(first: Point, second: Point, third: Point): void {
		for (const [x, z] of [first, second, third]) this.positions.push(x, -z, 0);
		this.paint.push(0, 0, 0);
	}
}

/** Establishes the union of active cells, also when Paths has no sibling City. */
export function cellPaint(view: FlowView, cell: number): Paint {
	const paint = new Paint();
	if (!view.plan.fronts[cell].length) return paint;
	const { mesh, rings, network } = view;
	const role = view.blocks[cell]?.role ?? 'open';
	const start = mesh.cellStart[cell];
	for (const index of triangulate(rings[cell])) {
		const vertex = mesh.cellVertex[start + index];
		paint.vertex(rings[cell][index], surfaceCode[role], network.nodes[vertex].flow);
	}
	return paint;
}

/** Removes the fitted footprints from the pavement after all street layers. */
export function footprintCut(view: FlowView, cell: number): Paint {
	const paint = new Paint();
	for (const ring of view.blocks[cell]?.pieces ?? []) {
		for (let i = 2; i < ring.length; i++) paint.erase(ring[0], ring[i - 1], ring[i]);
	}
	return paint;
}

/** A curved, low approach replaces a straight bank margin. High crossings retain it. */
export function landingCut(view: FlowView, head: Bridgehead): Paint {
	const { street, node, deck, seat } = head;
	const paint = new Paint();
	if (!head.low || street.side < 0 || street.other >= 0) return paint;
	const inward = normal(street.from.point, street.to.point);
	const side = -Math.sign(dot(inward, seat.normal));
	const line = seat.at === 0 ? deck.sections : deck.sections.slice().reverse();
	const points = [offset(seat, side * seat.half)];
	const bend = node.links
		.map((link) => across(link, node))
		.find((next) => next.links.includes(street));
	if (!node.links.includes(street) && bend) points.push(bend.point);
	points.push(node.point, ...rail(view, head, line, side).reverse());
	const indices = triangulate(points);
	for (let i = 0; i < indices.length; i += 3)
		paint.erase(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]);
	return paint;
}

function triangulate(ring: Ring): number[] {
	const contour = ring.map((point) => new Vector2(...point));
	return ShapeUtils.triangulateShape(contour, []).flat();
}

function rail(
	view: FlowView,
	head: Bridgehead,
	line: readonly BridgeSection[],
	side: number
): Point[] {
	const bank = head.node.point;
	const flush = Math.abs(sampleGround(view.surface, bank).gap) < 1e-5;
	const points: Point[] = [];
	let closest = Infinity;
	let crossed = false;
	for (const section of line) {
		const point = offset(section, side * Math.max(0, section.half - railOverlap));
		const gap = distance(bank, point);
		if (gap > closest + (flush ? head.seat.half : 0)) break;
		closest = Math.min(closest, gap);
		points.push(point);
		if (crossed) break;
		crossed = flush && sampleGround(view.surface, point).gap < 0;
	}
	return points;
}
