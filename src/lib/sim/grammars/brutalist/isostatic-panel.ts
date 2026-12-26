/** Seats a perforated concrete panel against its recessed, floor-aligned glazing. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import type { Vector3 } from 'three/src/math/Vector3.js';
import { MaterialRole } from '../facade/facade-types.ts';
import { chartEdgeCuts } from './brutalist-frame.ts';
import { ARRIS, patch, WALL } from './brutalist-patch.ts';
import type {
	BrutalistStreams,
	BrutalistWriter,
	SurfacePoint,
	SurfaceStyle
} from './brutalist-writer.ts';
import { clipStressPolygon } from './isostatic-openings.ts';
import { narrowGlazingCut } from './monolith-reveal.ts';

const METAL = { role: MaterialRole.metal };
const SLAB = { role: MaterialRole.spandrel };
const GLAZING_ROLES = [{ role: MaterialRole.glass }, METAL] as const;
const QUAD = [
	[0, 1, 2],
	[0, 2, 3]
] as const;

/** Metric chart projection at the front or glass setback in meters. */
export type PanelPoint = (point: Vector2, depth: number) => SurfacePoint;

interface GridLine {
	readonly at: number;
	readonly solidAbove: boolean;
}

interface PaneTile {
	readonly ring: Vector2[];
	readonly style: SurfaceStyle;
}

/** One hole and its corresponding reveal and glass topology. */
export interface StressPane {
	readonly rim: Vector2[];
	readonly seat: Vector2[];
	readonly bevel: boolean;
	readonly tiles: PaneTile[];
	readonly cuts: Vector2[][];
}

type GlazingGrid = {
	readonly depth: number;
	readonly detail: number;
	readonly floor: number;
	readonly datum: number;
	readonly stride: number;
};

/** Plans the glass and opaque slab edges before committing to a mesh budget. */
export function stressPane(rim: Vector2[], grid: GlazingGrid): StressPane {
	const { depth, detail, floor, datum, stride } = grid;
	const seat = detail === 0 ? bevelSeat(rim, Math.min(0.075, depth * 0.24)) : rim;
	const faces = ShapeUtils.triangulateShape(seat.slice(), []).map((face) =>
		face.map((id) => seat[id])
	);
	if (detail === 2) {
		const tiles = faces.map((ring) => ({ ring, style: GLAZING_ROLES[0] }));
		return { rim, seat, bevel: false, tiles, cuts: seat.map(() => []) };
	}
	const floorLines = gridLines(seat, 'y', datum, floor * stride, 0.28);
	const rows = floorLines.filter((_, i) => {
		const pair = i - (i % 2);
		return faces.every(
			(face) =>
				!narrowGlazingCut(face, floorLines[pair].at) &&
				!narrowGlazingCut(face, floorLines[pair + 1].at)
		);
	});
	const courses = faces.flatMap((face) => cutTiles(face, 'y', rows));
	// Avoid thin triangles where a mullion would nearly coincide with a slab cut.
	const points = courses.flatMap(({ ring }) => ring);
	const columns = detail === 0 ? gridLines(points, 'x', 0, 1.65 * stride, 0.065) : [];
	const tiles = courses.flatMap(({ ring, solid }) =>
		cutTiles(ring, 'x', columns).map(({ ring, solid: mullion }) => ({
			ring,
			style: solid ? SLAB : GLAZING_ROLES[Number(mullion)]
		}))
	);
	const cuts = seat.map((start, i) =>
		chartEdgeCuts(start, seat[(i + 1) % seat.length], rows, columns)
	);
	return { rim, seat, bevel: seat !== rim, tiles, cuts };
}

/** Writes one facade facet with the pane boundaries shared by glass and concrete. */
export function writeStressPanel(
	streams: BrutalistStreams,
	outer: SurfacePoint[],
	panes: readonly StressPane[],
	point: PanelPoint,
	{ depth, glass }: { depth: number; glass: SurfaceStyle },
	distant: boolean
): void {
	const [a, b, , d] = outer;
	const normal = revealNormal(a, b, d);
	const holes = panes.map(({ rim }) => rim.map((station) => point(station, 0)));
	patch(streams.opaque, outer, holes, normal, WALL, 0.000002);
	for (const [i, pane] of panes.entries()) {
		writeReveal(streams.opaque, holes[i], pane, point, depth);
		for (const { ring, style } of pane.tiles) {
			const back = ring.map((station) => point(station, depth));
			const target = style.role === MaterialRole.glass && !distant ? streams.glass : streams.opaque;
			target.face(back, fan(back.length), normal, target === streams.glass ? glass : style);
		}
	}
}

function writeReveal(
	opaque: BrutalistWriter,
	front: SurfacePoint[],
	{ seat, cuts, bevel }: StressPane,
	point: PanelPoint,
	depth: number
): void {
	const arris = Math.min(0.075, depth * 0.24);
	const throat = bevel ? seat.map((station) => point(station, arris)) : front;
	const back = seat.map((station) => point(station, depth));
	for (const [i, from] of throat.entries()) {
		const j = (i + 1) % throat.length;
		if (bevel) opaque.strip([front[i], front[j], throat[j], from], ARRIS);
		const edge = cuts[i].map((station) => point(station, depth)).reverse();
		const boundary = [from, throat[j], back[j], ...edge, back[i]];
		opaque.face(boundary, fan(boundary.length), revealNormal(from, throat[j], back[i]), WALL);
	}
}

function revealNormal(from: SurfacePoint, next: SurfacePoint, back: SurfacePoint): Vector3 {
	return next.point.clone().sub(from.point).cross(back.point.clone().sub(from.point)).normalize();
}

function fan(length: number): readonly (readonly number[])[] {
	if (length === 4) return QUAD;
	return Array.from({ length: length - 2 }, (_, i) => [0, i + 1, i + 2]);
}

function bevelSeat(ring: Vector2[], limit: number): Vector2[] {
	const center = ring
		.reduce((sum, point) => sum.add(point), new Vector2())
		.divideScalar(ring.length);
	const clearance = ring.reduce((minimum, a, i) => {
		const edge = ring[(i + 1) % ring.length].clone().sub(a);
		return Math.min(minimum, edge.cross(center.clone().sub(a)) / edge.length());
	}, Infinity);
	if (clearance < 0.04) return ring;
	const radius = Math.max(...ring.map((point) => point.distanceTo(center)));
	const fraction = Math.min(0.13, limit / radius);
	return ring.map((point) => point.clone().lerp(center, fraction));
}

function gridLines(
	ring: readonly Vector2[],
	axis: 'x' | 'y',
	origin: number,
	pitch: number,
	width: number
): GridLine[] {
	const values = ring.map((point) => point[axis]);
	const low = Math.min(...values);
	const high = Math.max(...values);
	const lines: GridLine[] = [];
	const margin = Math.min(0.008, pitch * 0.025);
	const half = Math.min(width / 2, pitch * 0.14);
	for (let i = Math.ceil((low - half - origin) / pitch); origin + i * pitch - half < high; i++) {
		const at = origin + i * pitch;
		const edges = [at - half, at + half];
		if (edges.some((edge) => values.some((value) => Math.abs(value - edge) < margin))) continue;
		lines.push({ at: edges[0], solidAbove: true }, { at: edges[1], solidAbove: false });
	}
	return lines;
}

function cutTiles(
	polygon: Vector2[],
	axis: 'x' | 'y',
	lines: readonly GridLine[]
): { ring: Vector2[]; solid: boolean }[] {
	const tiles = [];
	let ring = polygon;
	let solid = false;
	for (const line of lines) {
		if (ring.every((point) => point[axis] >= line.at)) {
			solid = line.solidAbove;
			continue;
		}
		if (ring.every((point) => point[axis] <= line.at)) break;
		const slice = clipStressPolygon(ring, axis, line.at, -1);
		if (slice.length >= 3) tiles.push({ ring: slice, solid });
		ring = clipStressPolygon(ring, axis, line.at, 1);
		solid = line.solidAbove;
	}
	if (ring.length >= 3) tiles.push({ ring, solid });
	return tiles;
}
