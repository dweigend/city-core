/**
 * WebGPU geometry builders for `EnvelopeOverlay`: instanced trapezoidal panels (with automatic
 * profile-station subdivision for curved scopes) reading `positionGeometry` + one interleaved
 * instance buffer (2 vertex buffers total), plus curved/flat scope wireframes.
 */

import { attribute, mix, positionGeometry, vec2 } from 'three/tsl';
import {
	BufferAttribute,
	BufferGeometry,
	InstancedInterleavedBuffer,
	InstancedMesh,
	InterleavedBufferAttribute,
	Matrix4,
	type MeshStandardNodeMaterial,
	Vector3
} from 'three/webgpu';
import { type Scope, scopePoint } from '../sim/envelope/envelope-scope.ts';
import { buildTrapezoidFrame, type TrapezoidFrame } from '../sim/envelope/scope-frame.ts';
import { sampleProfileSubEdge } from '../sim/envelope/volume-profile.ts';
import type { Vec2, Vec3 } from '../sim/ports.ts';
import type { EnvelopePalette } from './envelope-palette.ts';
import { resolveHashRgb, resolveShade } from './scope-debug-color.ts';

const PANEL_OFFSET = 0.018;
const WIRE_OFFSET = 0.03;
const CURVE_EPS = 1e-4;
const PANEL_STRIDE = 18;
const UNIT_QUAD = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]);
const UNIT_QUAD_NORMALS = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
const PANEL_LAYOUT: readonly [string, number][] = [
	['panelOrigin', 3],
	['panelU', 3],
	['panelV', 3],
	['panelShape', 4],
	['panelStyle', 2],
	['panelFallback', 3]
];

type CurvedRow = readonly [a: Vec2, b: Vec2, y: number];
type PanelInstance = { readonly scope: Scope; readonly frame: TrapezoidFrame };

/**
 * Live TSL panel material: reads untouched `positionGeometry` (`[0..1]^2` unit quad) and computes
 * explicit world coordinates from per-instance interleaved attributes (never `positionLocal`).
 */
export function createPanelMaterial(
	palette: EnvelopePalette,
	translucent = false
): MeshStandardNodeMaterial {
	const shape = attribute('panelShape', 'vec4');
	const pStyle = attribute('panelStyle', 'vec2');
	const tu = positionGeometry.x;
	const tv = positionGeometry.y;
	const uMetric = mix(tu.mul(shape.x), shape.z.add(tu.mul(shape.w)), tv);
	const vMetric = tv.mul(shape.y);
	const material = palette.createMaterial({
		slot: pStyle.x,
		fallback: attribute('panelFallback', 'vec3'),
		shade: pStyle.y,
		uv: vec2(uMetric, vMetric),
		doubleSide: true,
		translucent
	});
	material.positionNode = attribute('panelOrigin', 'vec3')
		.add(attribute('panelU', 'vec3').mul(uMetric))
		.add(attribute('panelV', 'vec3').mul(vMetric));
	material.flatShading = true;
	return material;
}

/** Batches planar and curved panels on structural edits. The draw owns the mesh and geometry. */
export function buildPanelMesh(
	material: MeshStandardNodeMaterial,
	scopes: readonly Scope[],
	palette: EnvelopePalette,
	offset = PANEL_OFFSET
): InstancedMesh {
	const instances = collectPanelInstances(scopes, offset);
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(UNIT_QUAD, 3));
	geometry.setAttribute('normal', new BufferAttribute(UNIT_QUAD_NORMALS, 3));
	const data = new Float32Array(instances.length * PANEL_STRIDE);
	const mesh = new InstancedMesh(geometry, material, instances.length);
	const basis = new Matrix4();
	const scratch = [new Vector3(), new Vector3(), new Vector3()] as const;
	for (let i = 0; i < instances.length; i++) {
		const { scope, frame } = instances[i];
		const at = i * PANEL_STRIDE;
		data.set(frame.origin, at);
		data.set(frame.u, at + 3);
		data.set(frame.v, at + 6);
		data.set([frame.bottomSpan, frame.height, frame.topOffset, frame.topSpan], at + 9);
		data.set([palette.slotFor(palette.tokenOf(scope)), resolveShade(scope)], at + 13);
		data.set(resolveHashRgb(scope.label), at + 15);
		mesh.setMatrixAt(i, panelBoundsBasis(frame, basis, scratch));
	}
	bindPanelAttributes(geometry, data);
	mesh.instanceMatrix.needsUpdate = true;
	mesh.castShadow = !material.transparent;
	mesh.receiveShadow = !material.transparent;
	if (material.transparent) mesh.renderOrder = 2;
	return mesh;
}

/** Builds LineSegments outlining every visible flat or curved scope slightly outside the wall. */
export function buildWireGeometry(scopes: readonly Scope[]): BufferGeometry {
	const positions: number[] = [];
	for (const scope of scopes) appendScopeWire(positions, scope);
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
	return geometry;
}

function bindPanelAttributes(geometry: BufferGeometry, data: Float32Array): void {
	const buffer = new InstancedInterleavedBuffer(data, PANEL_STRIDE, 1);
	let offset = 0;
	for (const [name, size] of PANEL_LAYOUT) {
		geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
		offset += size;
	}
}

function collectPanelInstances(scopes: readonly Scope[], offset: number): PanelInstance[] {
	const out: PanelInstance[] = [];
	for (const scope of scopes) {
		const rows = sampleCurvedRows(scope, offset);
		if (rows) appendCurvedPanels(out, scope, rows);
		else out.push({ scope, frame: flatPanelFrame(scope, offset) });
	}
	return out;
}

function flatPanelFrame(scope: Scope, offset: number): TrapezoidFrame {
	const { u, v, w, size, topOffset, topSpan } = scope;
	const origin = scopePoint(scope, 0, 0, offset);
	return { origin, u, v, w, bottomSpan: size[0], height: size[1], topOffset, topSpan };
}

function appendCurvedPanels(out: PanelInstance[], scope: Scope, rows: readonly CurvedRow[]): void {
	for (let i = 0; i < rows.length - 1; i++) {
		const [a0, b0, y0] = rows[i];
		const [a1, b1, y1] = rows[i + 1];
		const frame = buildTrapezoidFrame(a0, b0, y0, a1, b1, y1);
		if (frame) out.push({ scope, frame });
	}
}

function sampleCurvedRows(scope: Scope, offset: number): CurvedRow[] | null {
	if (scope.profile.length <= 2) return null;
	const cuts = [scope.y0];
	for (const station of scope.profile) {
		if (station.y > scope.y0 + CURVE_EPS && station.y < scope.y1 - CURVE_EPS) cuts.push(station.y);
	}
	if (cuts.length === 1) return null;
	cuts.push(scope.y1);
	const edges = cuts.map((y) =>
		sampleProfileSubEdge(scope.profile, scope.context.edgeIndex, y, scope.uFrac)
	);
	if (offset === 0) return cuts.map((y, i) => [edges[i][0], edges[i][1], y]);
	const normals = cuts.slice(0, -1).map((y, i) => {
		const [a0, b0] = edges[i];
		const [a1, b1] = edges[i + 1];
		return buildTrapezoidFrame(a0, b0, y, a1, b1, cuts[i + 1])?.w ?? scope.w;
	});
	return cuts.map((y, i): CurvedRow => {
		const normal = averageNormal(normals[i - 1], normals[i]);
		const [ox, oy, oz] = [normal[0] * offset, normal[1] * offset, normal[2] * offset];
		const [a, b] = edges[i];
		return [[a[0] + ox, a[1] + oz], [b[0] + ox, b[1] + oz], y + oy];
	});
}

function averageNormal(prev: Vec3 | undefined, next: Vec3 | undefined): Vec3 {
	if (!prev) return next ?? [0, 1, 0];
	if (!next) return prev;
	const [x, y, z] = [prev[0] + next[0], prev[1] + next[1], prev[2] + next[2]];
	const len = Math.hypot(x, y, z);
	return len > 1e-6 ? [x / len, y / len, z / len] : next;
}

function appendScopeWire(positions: number[], scope: Scope): void {
	const curved = sampleCurvedRows(scope, WIRE_OFFSET);
	const pt = (u: number, v: number): Vec3 => scopePoint(scope, u, v, WIRE_OFFSET);
	const rows: readonly (readonly [Vec3, Vec3])[] = curved
		? curved.map(([a, b, y]) => [
				[a[0], y, a[1]],
				[b[0], y, b[1]]
			])
		: [
				[pt(0, 0), pt(scope.size[0], 0)],
				[pt(scope.topOffset, scope.size[1]), pt(scope.topOffset + scope.topSpan, scope.size[1])]
			];
	pushLine(positions, rows[0][0], rows[0][1]);
	pushLine(positions, rows[rows.length - 1][0], rows[rows.length - 1][1]);
	for (let i = 0; i < rows.length - 1; i++) {
		pushLine(positions, rows[i][0], rows[i + 1][0]);
		pushLine(positions, rows[i][1], rows[i + 1][1]);
	}
}

function panelBoundsBasis(
	frame: TrapezoidFrame,
	target: Matrix4,
	[uAxis, vAxis, wAxis]: readonly [Vector3, Vector3, Vector3]
): Matrix4 {
	const minU = Math.min(0, frame.topOffset);
	const spanU = Math.max(1e-4, Math.max(frame.bottomSpan, frame.topOffset + frame.topSpan) - minU);
	uAxis.set(frame.u[0] * spanU, frame.u[1] * spanU, frame.u[2] * spanU);
	vAxis.set(frame.v[0] * frame.height, frame.v[1] * frame.height, frame.v[2] * frame.height);
	wAxis.set(frame.w[0], frame.w[1], frame.w[2]);
	return target
		.makeBasis(uAxis, vAxis, wAxis)
		.setPosition(
			frame.origin[0] + frame.u[0] * minU,
			frame.origin[1] + frame.u[1] * minU,
			frame.origin[2] + frame.u[2] * minU
		);
}

function pushLine(positions: number[], from: Vec3, to: Vec3): void {
	positions.push(from[0], from[1], from[2], to[0], to[1], to[2]);
}
