/** Writes contour vertices and the independent color attributes. */

import { smoothstep } from 'three/src/math/MathUtils.js';
import type { Scope } from '../../envelope/envelope-scope.ts';
import {
	type CellContext,
	DRIFT_PACK_SCALE,
	LINING_PACK_SCALE,
	MINERAL_COUNT,
	SLOTS,
	type SpectrumBuffers
} from './spectrum-types.ts';

const CONTOUR = SLOTS * 3;

/** Emits each surface with its own normal and tone at shared contour positions. */
export function emitVertices(
	context: CellContext,
	buffers: SpectrumBuffers,
	stations: number,
	vertex: number
): number {
	const { scope } = context;
	const { pose, tones, contours } = buffers;
	const start = vertex;
	const lip = stations + 1;
	toWorld(contours, scope, (lip + 3) * CONTOUR + 3);
	vertex = emitFlat(buffers, scope, vertex, 0, 0, tones[0], 0);
	vertex = emitFlat(buffers, scope, vertex, 1, 0, 1, 0);
	for (let ring = 1; ring <= lip; ring++) {
		vertex = emitSmooth(buffers, vertex, ring, Math.max(1, ring - 1), Math.min(lip, ring + 1));
	}
	const shade = tones[lip + 2];
	const brightness = 1 - 0.44 * shade;
	vertex = emitFlat(buffers, scope, vertex, lip, shade, brightness, 0);
	vertex = emitFlat(buffers, scope, vertex, lip + 1, shade, brightness * tones[1], 0);
	vertex = emitSmooth(buffers, vertex, lip + 1, lip + 1, lip + 2);
	vertex = emitSmooth(buffers, vertex, lip + 2, lip + 1, lip + 2);
	vertex = emitFlat(buffers, scope, vertex, lip + 2, shade, brightness, pose.cavity, SLOTS + 1);
	writeCellMeta(buffers.cellMeta, start, vertex, context);
	return vertex;
}

function emitFlat(
	buffers: SpectrumBuffers,
	scope: Scope,
	vertex: number,
	ring: number,
	shade: number,
	brightness: number,
	cavity: number,
	count = SLOTS
): number {
	const { pose, contours, positions, normals, toneMeta } = buffers;
	const { u, v, w } = scope;
	const frame = ring <= 1;
	const nx = frame ? 0 : -pose.slopeX;
	const ny = frame ? 0 : -pose.slopeY;
	const scale = 1 / Math.sqrt(1 + nx * nx + ny * ny);
	const x = (w[0] + nx * u[0] + ny * v[0]) * scale;
	const y = (w[1] + nx * u[1] + ny * v[1]) * scale;
	const z = (w[2] + nx * u[2] + ny * v[2]) * scale;
	for (let slot = 0; slot < count; slot++) {
		const point = ring * CONTOUR + 3 * slot;
		const target = vertex * 3;
		copyPoint(positions, target, contours, point);
		normals[target] = x;
		normals[target + 1] = y;
		normals[target + 2] = z;
		writeTone(toneMeta, vertex++, Number(frame), shade, brightness, cavity);
	}
	return vertex;
}

function emitSmooth(
	buffers: SpectrumBuffers,
	vertex: number,
	ring: number,
	low: number,
	high: number
): number {
	const { tones } = buffers;
	const lining = high === low + 1 && ring >= tones[3] + 1;
	const shade = ring === 1 ? 0 : tones[Math.min(ring, tones[3]) + 2];
	const ambient = lining ? tones[1 + ring - low] : 1;
	const brightness = (1 - 0.44 * shade) * ambient;
	for (let edge = 0; edge < SLOTS; edge++) {
		writeStripVertex(buffers, vertex, ring, low, high, edge, edge);
		writeStripVertex(buffers, vertex + 1, ring, low, high, (edge + 1) % SLOTS, edge);
		writeTone(buffers.toneMeta, vertex++, 0, shade, brightness, 0);
		writeTone(buffers.toneMeta, vertex++, 0, shade, brightness, 0);
	}
	return vertex;
}

function writeStripVertex(
	buffers: SpectrumBuffers,
	vertex: number,
	ring: number,
	low: number,
	high: number,
	slot: number,
	edge: number
): void {
	const { contours, pose, positions, normals } = buffers;
	const start = ring * CONTOUR;
	const edgeStart = start + 3 * edge;
	const edgeEnd = start + 3 * ((edge + 1) % SLOTS);
	const previous = start + 3 * ((slot + SLOTS - 1) % SLOTS);
	const next = start + 3 * ((slot + 1) % SLOTS);
	const x = tangent(contours, edgeStart, edgeEnd, previous, next, pose.round);
	const y = tangent(contours, edgeStart + 1, edgeEnd + 1, previous + 1, next + 1, pose.round);
	const w = tangent(contours, edgeStart + 2, edgeEnd + 2, previous + 2, next + 2, pose.round);
	const under = low * CONTOUR + 3 * slot;
	const over = high * CONTOUR + 3 * slot;
	const alongX = contours[over] - contours[under];
	const alongY = contours[over + 1] - contours[under + 1];
	const alongW = contours[over + 2] - contours[under + 2];
	const nx = y * alongW - w * alongY;
	const ny = w * alongX - x * alongW;
	const nz = x * alongY - y * alongX;
	const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
	const scale = length > 0 ? 1 / length : 0;
	const target = vertex * 3;
	copyPoint(positions, target, contours, start + 3 * slot);
	normals[target] = nx * scale;
	normals[target + 1] = ny * scale;
	normals[target + 2] = length > 0 ? nz * scale : 1;
}

function copyPoint(
	positions: Float32Array,
	target: number,
	contours: Float64Array,
	point: number
): void {
	positions[target] = contours[point];
	positions[target + 1] = contours[point + 1];
	positions[target + 2] = contours[point + 2];
}

function tangent(
	points: Float64Array,
	start: number,
	end: number,
	previous: number,
	next: number,
	round: number
): number {
	return (
		(points[end] - points[start]) * (1 - round) + 0.5 * (points[next] - points[previous]) * round
	);
}

function toWorld(points: Float64Array, { origin, u, v, w }: Scope, end: number): void {
	const [ox, oy, oz] = origin;
	const [ux, uy, uz] = u;
	const [vx, vy, vz] = v;
	const [wx, wy, wz] = w;
	for (let i = 0; i < end; i += 3) {
		const x = points[i];
		const y = points[i + 1];
		const depth = points[i + 2];
		points[i] = ox + x * ux + y * vx + depth * wx;
		points[i + 1] = oy + x * uy + y * vy + depth * wy;
		points[i + 2] = oz + x * uz + y * vz + depth * wz;
	}
}
function writeTone(
	target: Float32Array,
	vertex: number,
	frame: number,
	shade: number,
	brightness: number,
	cavity: number
): void {
	const i = vertex * 4;
	target[i] = frame;
	target[i + 1] = shade;
	target[i + 2] = brightness;
	target[i + 3] = cavity;
}

function writeCellMeta(
	target: Float32Array,
	first: number,
	end: number,
	context: CellContext
): void {
	const fade = smoothstep(context.radius, 0.04, 0.28);
	const mineral = Math.floor(context.mineral * MINERAL_COUNT);
	const packed = Math.floor(context.drift * DRIFT_PACK_SCALE) + context.lining * LINING_PACK_SCALE;
	for (let i = 4 * first; i < 4 * end; i += 4) {
		target[i] = context.accent;
		target[i + 1] = fade;
		target[i + 2] = mineral;
		target[i + 3] = packed;
	}
}
