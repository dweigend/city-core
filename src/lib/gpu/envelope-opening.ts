/**
 * TSL 9-slice framed openings for `EnvelopeOverlay`: one `InstancedMesh` draw call for every
 * `opening` leaf. One unit mesh deforms in the vertex shader from per-instance scope size and
 * metric frame/sill/reveal thicknesses, so frames never stretch (A8, A9).
 */

import { attribute, clamp, cross, float, max, min, mix, select, vec2, vec3 } from 'three/tsl';
import {
	BufferGeometry,
	InstancedInterleavedBuffer,
	InstancedMesh,
	InterleavedBuffer,
	InterleavedBufferAttribute,
	Matrix4,
	type MeshStandardNodeMaterial,
	Vector3
} from 'three/webgpu';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import { appendOpeningUnit, OPENING_VERTEX_STRIDE } from './envelope-opening-unit.ts';
import type { EnvelopePalette } from './envelope-palette.ts';

/** Defaults in meters for `opening` leaves that omit a thickness. */
export const OPENING_DEFAULTS = Object.freeze({ frame: 0.08, reveal: 0.18, depth: 0 });

const MAX_FRAME_SHARE = 0.4;
const INSTANCE_STRIDE = 21;
const FALLBACK_GRAY = 0.62;

/** Builds the live 9-slice material: vertex deformation plus role-selected palette slots. */
export function createOpeningMaterial(palette: EnvelopePalette): MeshStandardNodeMaterial {
	const sliceU = attribute('sliceU', 'vec2');
	const sliceV = attribute('sliceV', 'vec3');
	const sliceW = attribute('sliceW', 'vec3');
	const size = attribute('openingSize', 'vec4');
	const depth = attribute('openingDepth', 'vec2');
	const slots = attribute('openingSlots', 'vec4');
	const taper = attribute('openingTaper', 'vec2');
	const axisU = attribute('openingU', 'vec3');
	const axisV = attribute('openingV', 'vec3');
	const v = sliceV.x.mul(size.y).add(sliceV.y.mul(size.z)).add(sliceV.z.mul(size.w));
	const tv = clamp(v.div(max(size.y, float(1e-4))), float(0), float(1));
	const uSpan = mix(size.x, taper.y, tv);
	const uFrame = min(size.z, uSpan.mul(MAX_FRAME_SHARE));
	const u = taper.x.mul(tv).add(sliceU.x.mul(uSpan)).add(sliceU.y.mul(uFrame));
	const frontW = select(
		sliceW.x.greaterThan(1.5),
		select(size.w.greaterThan(0.0001), depth.x, float(0)),
		sliceW.x.mul(depth.x)
	);
	const w = frontW.sub(sliceW.y.mul(depth.y));
	const role = sliceW.z;
	const material = palette.createMaterial({
		slot: select(role.lessThan(0.5), slots.x, select(role.lessThan(1.5), slots.y, slots.z)),
		fallback: vec3(FALLBACK_GRAY, FALLBACK_GRAY, FALLBACK_GRAY),
		shade: slots.w,
		uv: vec2(u, v)
	});
	material.positionNode = attribute('openingOrigin', 'vec3')
		.add(axisU.mul(u))
		.add(axisV.mul(v))
		.add(cross(axisU, axisV).mul(w));
	material.flatShading = true;
	return material;
}

/** Builds one instanced 9-slice mesh for `opening` leaves (one draw call). */
export function buildOpeningMesh(
	material: MeshStandardNodeMaterial,
	scopes: readonly Scope[],
	palette: EnvelopePalette,
	shadeOf: (scope: Scope) => number
): InstancedMesh {
	const geometry = buildUnitGeometry();
	const data = new Float32Array(scopes.length * INSTANCE_STRIDE);
	const mesh = new InstancedMesh(geometry, material, scopes.length);
	const basis = new Matrix4();
	for (let i = 0; i < scopes.length; i++) {
		writeInstance(data, i * INSTANCE_STRIDE, scopes[i], palette, shadeOf(scopes[i]));
		mesh.setMatrixAt(i, boundsBasis(scopes[i], basis));
	}
	attachOpeningAttributes(geometry, data);
	mesh.instanceMatrix.needsUpdate = true;
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	return mesh;
}

function attachOpeningAttributes(geometry: BufferGeometry, data: Float32Array): void {
	const buffer = new InstancedInterleavedBuffer(data, INSTANCE_STRIDE, 1);
	const layout: readonly [string, number][] = [
		['openingOrigin', 3],
		['openingU', 3],
		['openingV', 3],
		['openingSize', 4],
		['openingDepth', 2],
		['openingSlots', 4],
		['openingTaper', 2]
	];
	let offset = 0;
	for (const [name, itemSize] of layout) {
		geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, itemSize, offset));
		offset += itemSize;
	}
}

function buildUnitGeometry(): BufferGeometry {
	const vertices: number[] = [];
	appendOpeningUnit(vertices);
	const buffer = new InterleavedBuffer(Float32Array.from(vertices), OPENING_VERTEX_STRIDE);
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new InterleavedBufferAttribute(buffer, 3, 0));
	geometry.setAttribute('normal', new InterleavedBufferAttribute(buffer, 3, 3));
	geometry.setAttribute('sliceU', new InterleavedBufferAttribute(buffer, 2, 6));
	geometry.setAttribute('sliceV', new InterleavedBufferAttribute(buffer, 3, 8));
	geometry.setAttribute('sliceW', new InterleavedBufferAttribute(buffer, 3, 11));
	return geometry;
}

function writeInstance(
	data: Float32Array,
	at: number,
	scope: Scope,
	palette: EnvelopePalette,
	shade: number
): void {
	const part = scope.part;
	const [width, height] = scope.size;
	const maxSpan = Math.max(width, scope.topSpan);
	const frame = Math.min(
		part?.frame ?? OPENING_DEFAULTS.frame,
		maxSpan * MAX_FRAME_SHARE,
		height * MAX_FRAME_SHARE
	);
	const sill = Math.min(part?.sill ?? frame, height * MAX_FRAME_SHARE);
	const glass = palette.slotFor(palette.tokenOf(scope));
	const frameSlot = part?.frameMaterial ? palette.slotFor(part.frameMaterial) : glass;
	const revealSlot = part?.revealMaterial ? palette.slotFor(part.revealMaterial) : frameSlot;
	data.set(scope.origin, at);
	data.set(scope.u, at + 3);
	data.set(scope.v, at + 6);
	data.set([width, height, frame, sill], at + 9);
	data.set(
		[part?.depth ?? OPENING_DEFAULTS.depth, part?.reveal ?? OPENING_DEFAULTS.reveal],
		at + 13
	);
	data.set([frameSlot, revealSlot, glass, shade], at + 15);
	data.set([scope.topOffset, scope.topSpan], at + 19);
}

function boundsBasis(scope: Scope, target: Matrix4): Matrix4 {
	const [width, height] = scope.size;
	const minU = Math.min(0, scope.topOffset);
	const spanU = Math.max(1e-4, Math.max(width, scope.topOffset + scope.topSpan) - minU);
	const reach = Math.max(
		1,
		(scope.part?.depth ?? 0) + (scope.part?.reveal ?? OPENING_DEFAULTS.reveal)
	);
	const axisU = new Vector3(...scope.u).multiplyScalar(spanU);
	const axisV = new Vector3(...scope.v).multiplyScalar(height);
	const axisW = new Vector3(...scope.w).multiplyScalar(reach);
	const ox = scope.origin[0] + scope.u[0] * minU;
	const oy = scope.origin[1] + scope.u[1] * minU;
	const oz = scope.origin[2] + scope.u[2] * minU;
	return target.makeBasis(axisU, axisV, axisW).setPosition(ox, oy, oz);
}
