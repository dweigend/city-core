/**
 * Samples both contour families of the primitive Schwarz P half-layer in a reusable grid.
 * @source https://doi.org/10.1016/S0009-2614(00)01418-4 (Gandy et al., via city-reference/surface-sample-primitive-nodal-field.ts)
 */

import { Vector3 } from 'three/src/math/Vector3.js';
import { chartPoint, radialNormal, type WallFrame } from '../core/brutalist-frame.ts';
import { flipped, pairedStencil, WALL } from '../core/brutalist-patch.ts';
import type { BrutalistWriter } from '../core/brutalist-writer.ts';
import { easedInset } from './continua-collar.ts';

const PI = Math.PI;
const SIGNS_X = [1, -1, -1, 1];
const SIGNS_Y = [1, 1, -1, -1];

/** Metric tile center, phase scales, inset, level at the center and derivative per vertical meter. */
export interface Saddle {
	readonly frame: WallFrame;
	readonly u: number;
	readonly y: number;
	readonly scaleX: number;
	readonly scaleY: number;
	readonly depth: number;
	readonly level: number;
	readonly slope: number;
	/** Lower, right, upper and left sides that meet flat concrete. */
	readonly border: readonly boolean[];
}

interface Sample {
	readonly point: Vector3;
	readonly normal: Vector3;
	u: number;
	ao: number;
}

type Signs = readonly [number, number];
interface Sector {
	readonly points: Sample[];
	readonly normals: Vector3[];
	readonly land: Sample[];
	readonly landNormals: Vector3[];
}

/** Reserves the shared grid, contour cosine tables and connectivity for one facade. */
export function saddleGrid(levels: number, angles: number) {
	const stride = angles + 1;
	const center = levels * stride;
	const size = 2 * center + stride;
	const faces = pairedStencil(levels, stride);
	const land = Array.from({ length: angles }, (_, i) => [0, i + 2, i + 1]);
	const sectors = SIGNS_X.map((): Sector => {
		const points = Array.from({ length: size }, sample);
		const land = [sample()];
		const landNormals = [land[0].normal, ...vectors(stride)];
		return { points, normals: points.map(({ normal }) => normal), land, landNormals };
	});
	return {
		stride,
		angles,
		levels,
		center,
		sectors,
		amounts: cosineTable(levels),
		latitudes: cosineTable(angles),
		faces: [faces, flipped(faces)],
		fans: [land, flipped(land)]
	};
}

/** Indexed contour work grid shared by all saddle tiles of this LOD. */
export type SaddleGrid = ReturnType<typeof saddleGrid>;

/** Emits four sectors and returns throat and tile edges, valid until the next sample. */
export function saddleTile(writer: BrutalistWriter, tile: Saddle, grid: SaddleGrid) {
	const rim: Sample[] = [];
	const edges: Sample[][] = [[], [], [], []];
	for (const [i, sector] of grid.sectors.entries()) {
		const sign: Signs = [SIGNS_X[i], SIGNS_Y[i]];
		const reverse = i % 2;
		sampleSector(tile, grid, sector, sign);
		writer.face(sector.points, grid.faces[reverse], tile.frame.normal, WALL, sector.normals);
		writer.face(sector.land, grid.fans[reverse], tile.frame.normal, WALL, sector.landNormals);
		const arc = sector.points.slice(grid.center, grid.center + grid.stride);
		if (reverse) arc.reverse();
		rim.push(...arc.slice(0, -1));
		sides(edges, i, sector, grid);
	}
	for (const [i, edge] of edges.entries())
		edge.sort((a, b) => [a.u - b.u, a.point.y - b.point.y, b.u - a.u, b.point.y - a.point.y][i]);
	return { rim, edges };
}

function sampleSector(tile: Saddle, grid: SaddleGrid, sector: Sector, sign: Signs): void {
	const { levels, angles, center } = grid;
	const { land, landNormals, points } = sector;
	for (let row = 0; row <= levels; row++) contour(tile, grid, sector, sign, row, 1);
	for (let row = 1; row <= levels; row++) contour(tile, grid, sector, sign, row, -1);
	const corner = land[0];
	corner.u = tile.u + sign[0] * PI * tile.scaleX;
	radialNormal(tile.frame, corner.u, landNormals[0]);
	const y = tile.y + sign[1] * PI * tile.scaleY;
	chartPoint(tile.frame, corner.u, y, 0, corner.point, landNormals[0]);
	for (let i = 0; i <= angles; i++) {
		const item = points[center * 2 + i];
		land[i + 1] = item;
		radialNormal(tile.frame, item.u, landNormals[i + 1]);
	}
}

function contour(
	tile: Saddle,
	grid: SaddleGrid,
	{ points, normals }: Sector,
	[signX, signY]: Signs,
	row: number,
	direction: number
): void {
	const { angles, amounts, center, latitudes, levels, stride } = grid;
	const amount = amounts[row];
	const front = direction < 0;
	const end = front ? PI : 0;
	const rate = tile.slope * tile.scaleY * signY;
	const limit = latitude(tile.level + rate * end, rate, amount, direction);
	const offset = row * stride + (front ? center : 0);
	for (let i = 0; i <= angles; i++) {
		const index = front ? angles - i : i;
		const cosineY = 1 - limit * latitudes[index];
		const y = signY * (end + direction * Math.acos(cosineY));
		const localLevel = tile.level + tile.slope * tile.scaleY * y;
		const target = amount * (1 + direction * localLevel);
		const cosineX = index === angles ? 1 : Math.max(-1, Math.min(1, target - cosineY));
		const x = signX * (end + direction * Math.acos(cosineX));
		const cosineZ = row === levels ? -direction : localLevel - direction * target;
		const normal = normals[offset + i];
		// deviation: gradient after solving F=0, using the same cosines as the contour.
		normal.set(
			(-signX * sine(cosineX)) / tile.scaleX,
			(-signY * sine(cosineY)) / tile.scaleY - tile.slope,
			(PI * sine(cosineZ)) / tile.depth
		);
		const z = easedInset(tile, normal, x, y, Math.acos(cosineZ));
		place(tile, points[offset + i], normal, x, y, z);
	}
}

// deviation: solve the latitude endpoint by Newton iteration for the sloped level.
function latitude(level: number, rate: number, amount: number, direction: number): number {
	if (amount === 0) return 2;
	const target = amount * (1 + direction * level);
	let angle = Math.acos(target - 1);
	for (let i = 0; i < 5; i++)
		angle +=
			(1 + Math.cos(angle) - target - amount * rate * angle) / (Math.sin(angle) + amount * rate);
	return 1 - Math.cos(angle);
}

function place(tile: Saddle, sample: Sample, normal: Vector3, x: number, y: number, z: number) {
	const { frame, scaleX, scaleY, depth } = tile;
	sample.u = tile.u + x * scaleX;
	sample.ao = (z / PI) * 0.24;
	const inset = (z * depth) / PI;
	const radial = radialNormal(frame, sample.u, sample.point);
	const { x: nx, z: nz } = radial;
	chartPoint(frame, sample.u, tile.y + y * scaleY, inset, sample.point, radial);
	const along = frame.circle ? normal.x / (1 - inset / frame.circle.radius) : normal.x;
	normal.set(nz * along + nx * normal.z, normal.y, -nx * along + nz * normal.z).normalize();
}

function sides(edges: Sample[][], i: number, { points, land }: Sector, grid: SaddleGrid): void {
	const first = edges[[1, 3, 3, 1][i]];
	const last = edges[[2, 2, 0, 0][i]];
	first.push(land[0]);
	last.push(land[0]);
	if (i % 2 === 0) {
		first.push(points[0]);
		last.push(points[grid.angles]);
	}
	for (let row = 1; row <= grid.levels; row++) {
		const start = grid.center + row * grid.stride;
		first.push(points[start]);
		last.push(points[start + grid.angles]);
	}
}

function cosineTable(steps: number): number[] {
	return Array.from({ length: steps + 1 }, (_, i) => (1 - Math.cos((PI * i) / steps)) * 0.5);
}
function sine(cosine: number): number {
	return Math.sqrt(Math.max(0, 1 - cosine * cosine));
}
function sample(): Sample {
	return { point: new Vector3(), normal: new Vector3(), u: 0, ao: 0 };
}
function vectors(count: number): Vector3[] {
	return Array.from({ length: count }, () => new Vector3());
}
