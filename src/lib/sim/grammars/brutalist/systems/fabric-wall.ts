/** Writes one fabric-formed wall: smooth pillows and the glazed slots between them. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { radialNormal, type SurfacePoint } from '../core/brutalist-frame.ts';
import { UP, WALL } from '../core/brutalist-patch.ts';
import { foldPane } from '../core/fold-pane.ts';
import type { FoldRing, FoldSite, FoldWall } from '../core/fold-site.ts';
import { bulgeSlope, type PillowShape } from './fabric-membrane.ts';
import { type Course, courseShape, type FabricCast, type FabricRows } from './fabric-rows.ts';

/** One pillow: its first station and its rows between two ties. */
interface Pillow extends Course {
	readonly first: number;
	readonly samples: number;
	readonly depth: number;
	readonly shape: PillowShape;
	readonly rows: readonly (readonly SurfacePoint[])[];
}

/** Writes the wall at `index` from its sampled rows and returns the number of windows. */
export function writeFabricWall(
	site: FoldSite,
	index: number,
	rings: readonly FoldRing[],
	plan: FabricRows,
	{ depth, seed }: FabricCast
): number {
	const wall = site.walls[index];
	const rows = rings.map((ring) => ring[index]);
	if (wall.frame.party) return solidBand(site, rows, 0);
	const { samples } = plan;
	const starts = wall.stations.map((_, i) => i).filter((i) => i % (samples + 1) === 0);
	const courses = plan.pillows.map((course) => ({ course, rows: between(plan, rows, course) }));
	let openings = 0;
	for (const first of starts.filter((i) => i + samples < wall.stations.length)) {
		const { bay = 0 } = wall.stations[first];
		for (const { course, rows } of courses) {
			const shape = courseShape(plan, course, seed, wall.frame.key, bay);
			writePillow(site, wall, { ...course, first, samples, depth, shape, rows });
		}
		const slot = first + samples;
		if (wall.stations[slot].opening) openings += writeSlot(site, wall, slot, rows, plan);
	}
	return openings;
}

function between<Row>({ rows }: FabricRows, values: readonly Row[], { low, high }: Course): Row[] {
	return values.slice(rows.indexOf(low), rows.indexOf(high) + 1);
}

/** Emits one indexed grid with the analytic normals of the membrane. */
function writePillow({ streams }: FoldSite, wall: FoldWall, pillow: Pillow): void {
	const { rows, first, samples } = pillow;
	const stride = samples + 1;
	const points = rows.flatMap((row) => row.slice(first, first + stride));
	const normals = points.map((point, i) =>
		pillowNormal(wall, pillow, point, (i % stride) / samples)
	);
	const triangles = Array.from({ length: (rows.length - 1) * samples }, (_, cell) => {
		const a = Math.floor(cell / samples) * stride + (cell % samples);
		const c = a + stride + 1;
		return [
			[a, a + 1, c],
			[a, c, c - 1]
		];
	}).flat();
	streams.opaque.face(points, triangles, wall.frame.normal, WALL, normals);
}

function pillowNormal(
	{ frame }: FoldWall,
	{ first, samples, depth, shape, low, high, rows }: Pillow,
	{ point, u }: SurfacePoint,
	x: number
): Vector3 {
	const width = rows[0][first + samples].u - rows[0][first].u;
	const y = point.y - frame.origin.y;
	const [across, up] = bulgeSlope(shape, x, (y - low) / (high - low));
	const normal = radialNormal(frame, u);
	const along = new Vector3().crossVectors(UP, normal);
	return normal
		.addScaledVector(along, (-depth * across) / width)
		.addScaledVector(UP, (-depth * up) / (high - low))
		.normalize();
}

/** Seats one pane per window course between two ties; the bands around them stay concrete. */
function writeSlot(
	site: FoldSite,
	wall: FoldWall,
	slot: number,
	rows: readonly (readonly SurfacePoint[])[],
	plan: FabricRows
): number {
	let openings = 0;
	let tail = 0;
	for (const window of plan.windows) {
		const span = between(plan, rows, window).map((row) => [row[slot], row[slot + 1]] as const);
		if (!foldPane(site, wall, span)) continue;
		const low = plan.rows.indexOf(window.low);
		solidBand(site, rows.slice(tail, low + 1), slot);
		tail = low + span.length - 1;
		openings++;
	}
	solidBand(site, rows.slice(tail), slot);
	return openings;
}

function solidBand(
	{ streams }: FoldSite,
	rows: readonly (readonly SurfacePoint[])[],
	station: number
): 0 {
	for (const [i, row] of rows.slice(1).entries()) {
		const low = rows[i];
		streams.opaque.strip([low[station], low[station + 1], row[station + 1], row[station]], WALL);
	}
	return 0;
}
