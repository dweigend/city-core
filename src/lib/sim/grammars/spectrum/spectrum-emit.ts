/** Writes contour vertices and the independent color attributes. */

import { smoothstep } from 'three/src/math/MathUtils.js';
import type { Scope } from '../../envelope/envelope-scope.ts';
import {
	type CellContext,
	CONTOUR,
	DRIFT_PACK_SCALE,
	LINING_PACK_SCALE,
	MINERAL_COUNT,
	SLOTS,
	type SpectrumBuffers
} from './spectrum-types.ts';

/** Appends cell after cell to the vertex streams of reusable buffers. */
export class VertexEmitter {
	/** Vertices written so far. */
	count = 0;

	/** Starts at the first vertex of caller-owned buffers. */
	constructor(private readonly buffers: SpectrumBuffers) {}

	/** Emits each surface with its own normal and tone at shared contour positions. */
	emitCell(context: CellContext, stations: number): void {
		const { pose, tones, contours, cellMeta } = this.buffers;
		const { scope } = context;
		const start = this.count;
		const lip = stations + 1;
		toWorld(contours, scope, (lip + 3) * CONTOUR + 3);
		this.emitFlat(scope, 0, 0, tones[0], 0);
		this.emitFlat(scope, 1, 0, 1, 0);
		for (let ring = 1; ring <= lip; ring++) {
			this.emitSmooth(ring, Math.max(1, ring - 1), Math.min(lip, ring + 1));
		}
		const shade = tones[lip + 2];
		const brightness = 1 - 0.44 * shade;
		this.emitFlat(scope, lip, shade, brightness, 0);
		this.emitFlat(scope, lip + 1, shade, brightness * tones[1], 0);
		this.emitSmooth(lip + 1, lip + 1, lip + 2);
		this.emitSmooth(lip + 2, lip + 1, lip + 2);
		this.emitFlat(scope, lip + 2, shade, brightness, pose.cavity, SLOTS + 1);
		const fade = smoothstep(context.radius, 0.04, 0.28);
		const mineral = Math.floor(context.mineral * MINERAL_COUNT);
		const drift = Math.floor(context.drift * DRIFT_PACK_SCALE);
		const packed = drift + context.lining * LINING_PACK_SCALE;
		fill(cellMeta, start, this.count, context.accent, fade, mineral, packed);
	}

	/** One ring that faces the wall or, from the lip on, the tilted lip plane. */
	private emitFlat(
		{ u, v, w }: Scope,
		ring: number,
		shade: number,
		brightness: number,
		cavity: number,
		slots = SLOTS
	): void {
		const { pose, normals, toneMeta } = this.buffers;
		const frame = ring <= 1;
		const nx = frame ? 0 : -pose.slopeX;
		const ny = frame ? 0 : -pose.slopeY;
		const scale = 1 / Math.sqrt(1 + nx * nx + ny * ny);
		const x = (w[0] + nx * u[0] + ny * v[0]) * scale;
		const y = (w[1] + nx * u[1] + ny * v[1]) * scale;
		const z = (w[2] + nx * u[2] + ny * v[2]) * scale;
		const first = this.count;
		for (let slot = 0; slot < slots; slot++) {
			const target = (first + slot) * 3;
			this.copyPoint(target, ring * CONTOUR + 3 * slot);
			normals[target] = x;
			normals[target + 1] = y;
			normals[target + 2] = z;
		}
		this.count += slots;
		fill(toneMeta, first, this.count, Number(frame), shade, brightness, cavity);
	}

	/** One ring of vertex pairs per edge, shaded along the sweep from ring `low` to `high`. */
	private emitSmooth(ring: number, low: number, high: number): void {
		const { tones, toneMeta } = this.buffers;
		const lining = high === low + 1 && ring >= tones[3] + 1;
		const shade = ring === 1 ? 0 : tones[Math.min(ring, tones[3]) + 2];
		const ambient = lining ? tones[1 + ring - low] : 1;
		const brightness = (1 - 0.44 * shade) * ambient;
		const first = this.count;
		for (let edge = 0; edge < SLOTS; edge++) {
			this.emitStripVertex(ring, low, high, edge, edge);
			this.emitStripVertex(ring, low, high, (edge + 1) % SLOTS, edge);
		}
		fill(toneMeta, first, this.count, 0, shade, brightness, 0);
	}

	private emitStripVertex(ring: number, low: number, high: number, slot: number, edge: number) {
		const { contours, normals } = this.buffers;
		const x = this.tangent(ring, slot, edge, 0);
		const y = this.tangent(ring, slot, edge, 1);
		const w = this.tangent(ring, slot, edge, 2);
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
		const target = this.count++ * 3;
		this.copyPoint(target, ring * CONTOUR + 3 * slot);
		normals[target] = nx * scale;
		normals[target + 1] = ny * scale;
		normals[target + 2] = length > 0 ? nz * scale : 1;
	}

	/** Contour tangent on one axis, from the flat edge to the smooth neighbor chord by roundness. */
	private tangent(ring: number, slot: number, edge: number, axis: number): number {
		const { contours, pose } = this.buffers;
		const start = ring * CONTOUR + axis;
		const along = contours[start + 3 * ((edge + 1) % SLOTS)] - contours[start + 3 * edge];
		const next = contours[start + 3 * ((slot + 1) % SLOTS)];
		const previous = contours[start + 3 * ((slot + SLOTS - 1) % SLOTS)];
		return along * (1 - pose.round) + 0.5 * (next - previous) * pose.round;
	}

	private copyPoint(target: number, point: number): void {
		const { positions, contours } = this.buffers;
		positions[target] = contours[point];
		positions[target + 1] = contours[point + 1];
		positions[target + 2] = contours[point + 2];
	}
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

/** Writes one attribute of four channels to the vertices from `first` up to `end`. */
function fill(
	target: Float32Array,
	first: number,
	end: number,
	x: number,
	y: number,
	z: number,
	w: number
): void {
	for (let i = 4 * first; i < 4 * end; i += 4) {
		target[i] = x;
		target[i + 1] = y;
		target[i + 2] = z;
		target[i + 3] = w;
	}
}
