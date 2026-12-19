/**
 * Merged WebGPU relief solids for `EnvelopeOverlay`: every `box` and `band` leaf in one draw call
 * with metric `surfaceUV` (meters), per-vertex palette slots, subdivided curved bands, and
 * omitted internal/translucent top+bottom faces to eliminate double interior glass planes.
 */

import { BufferAttribute, BufferGeometry, Mesh, type MeshStandardNodeMaterial } from 'three/webgpu';
import {
	type ReliefSegment,
	reliefExtent,
	reliefSegments
} from '../sim/envelope/envelope-relief-math.ts';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import type { Vec3 } from '../sim/ports.ts';
import type { EnvelopeUniforms } from './envelope-style.ts';
import { resolveHashRgb } from './scope-debug-color.ts';

/** Options for `buildReliefMesh`. */
export interface ReliefMeshOptions {
	/** Omits top/bottom horizontal caps on translucent fold bands to avoid interior glass seams. */
	readonly translucent?: boolean;
}

const SOLID_FACES = [
	[3, 2, 6, 7],
	[1, 0, 4, 5],
	[0, 3, 7, 4],
	[2, 1, 5, 6],
	[4, 7, 6, 5],
	[0, 1, 2, 3]
] as const;

const QUAD_INDICES = [0, 1, 2, 0, 2, 3] as const;
const SIDE_FACE_INDICES = [0, 1, 2, 3] as const;

interface ReliefBuffers {
	readonly positions: Float32Array;
	readonly uvs: Float32Array;
	readonly slots: Float32Array;
	readonly fallbacks: Float32Array;
	readonly shades: Float32Array;
}

interface ReliefFinish {
	readonly slot: number;
	readonly rgb: readonly [number, number, number];
	readonly shade: number;
}

interface PreparedScope {
	readonly scope: Scope;
	readonly segments: readonly ReliefSegment[];
	readonly thick: number;
	readonly translucent: boolean;
}

/** Builds one merged relief mesh with metric UV and live palette slot attributes. */
export function buildReliefMesh(
	material: MeshStandardNodeMaterial,
	scopes: readonly Scope[],
	style: EnvelopeUniforms,
	shadeOf: (scope: Scope) => number,
	options: ReliefMeshOptions = {}
): Mesh {
	const translucent = options.translucent ?? false;
	const { prepared, totalQuads } = prepareScopes(scopes, translucent);
	const count = totalQuads * 6;
	const buffers: ReliefBuffers = {
		positions: new Float32Array(count * 3),
		uvs: new Float32Array(count * 2),
		slots: new Float32Array(count),
		fallbacks: new Float32Array(count * 3),
		shades: new Float32Array(count)
	};
	let cursor = 0;
	for (const item of prepared) {
		const finish: ReliefFinish = {
			slot: style.slotFor(item.scope.part?.material),
			rgb: resolveHashRgb(item.scope.label),
			shade: shadeOf(item.scope)
		};
		cursor = writeScopeSegments(buffers, cursor, item, finish);
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(buffers.positions, 3));
	geometry.setAttribute('surfaceUV', new BufferAttribute(buffers.uvs, 2));
	geometry.setAttribute('materialSlot', new BufferAttribute(buffers.slots, 1));
	geometry.setAttribute('fallbackColor', new BufferAttribute(buffers.fallbacks, 3));
	geometry.setAttribute('scopeShade', new BufferAttribute(buffers.shades, 1));
	geometry.computeVertexNormals();
	const mesh = new Mesh(geometry, material);
	mesh.castShadow = !translucent;
	mesh.receiveShadow = !translucent;
	return mesh;
}

function prepareScopes(
	scopes: readonly Scope[],
	translucent: boolean
): { prepared: PreparedScope[]; totalQuads: number } {
	const prepared: PreparedScope[] = [];
	let totalQuads = 0;
	for (const scope of scopes) {
		const segments = reliefSegments(scope);
		const [back, front] = reliefExtent(scope);
		const isTransBand = translucent && scope.part?.part === 'band';
		prepared.push({ scope, segments, thick: Math.abs(front - back), translucent: isTransBand });
		totalQuads += segments.length * 4 + (isTransBand ? 0 : 2);
	}
	return { prepared, totalQuads };
}

function writeScopeSegments(
	buffers: ReliefBuffers,
	first: number,
	item: PreparedScope,
	finish: ReliefFinish
): number {
	const width = item.scope.context.span;
	let vertex = first;
	for (let s = 0; s < item.segments.length; s++) {
		vertex = writeSegmentQuads(
			buffers,
			vertex,
			item.segments[s],
			width,
			item.thick,
			!item.translucent && s === item.segments.length - 1,
			!item.translucent && s === 0,
			finish
		);
	}
	return vertex;
}

function writeSegmentQuads(
	buffers: ReliefBuffers,
	start: number,
	segment: ReliefSegment,
	width: number,
	thick: number,
	capTop: boolean,
	capBottom: boolean,
	finish: ReliefFinish
): number {
	const { corners, height } = segment;
	const faceUvSizes: readonly (readonly [number, number])[] = [
		[width, height],
		[width, height],
		[thick, height],
		[thick, height],
		[width, thick],
		[width, thick]
	];
	let vertex = start;
	for (const f of SIDE_FACE_INDICES) {
		vertex = writeFace(buffers, vertex, corners, SOLID_FACES[f], faceUvSizes[f], finish);
	}
	if (capTop) {
		vertex = writeFace(buffers, vertex, corners, SOLID_FACES[4], faceUvSizes[4], finish);
	}
	if (capBottom) {
		vertex = writeFace(buffers, vertex, corners, SOLID_FACES[5], faceUvSizes[5], finish);
	}
	return vertex;
}

function writeFace(
	buffers: ReliefBuffers,
	start: number,
	corners: readonly Vec3[],
	face: readonly [number, number, number, number],
	uvSize: readonly [number, number],
	finish: ReliefFinish
): number {
	const [su, sv] = uvSize;
	const quadUv: readonly (readonly [number, number])[] = [
		[0, 0],
		[su, 0],
		[su, sv],
		[0, sv]
	];
	let vertex = start;
	for (const k of QUAD_INDICES) {
		buffers.positions.set(corners[face[k]], vertex * 3);
		buffers.uvs.set(quadUv[k], vertex * 2);
		buffers.fallbacks.set(finish.rgb, vertex * 3);
		buffers.slots[vertex] = finish.slot;
		buffers.shades[vertex] = finish.shade;
		vertex++;
	}
	return vertex;
}
