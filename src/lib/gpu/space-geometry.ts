/** Packs Space complexes into the merged lattice, volume and seam-portal buffers of one overlay. */

import { Earcut } from 'three/src/extras/Earcut.js';
import * as THREE from 'three/webgpu';
import {
	CELL_ZONE_BURIED,
	CELL_ZONE_CUT,
	FACE_ROLE_INTERNAL,
	FACE_ROLE_SEAM,
	type SpaceComplex
} from '../sim/space/space-complex.ts';

/** Indexed, world-space buffers for the three Space draws. The caller owns and disposes them. */
export interface SpaceGeometries {
	/** Line pairs with position and color: every face loop once per twin pair. */
	readonly lattice: THREE.BufferGeometry;
	/** Triangles with position, flat outward normal and color: faces without a twin. */
	readonly volumes: THREE.BufferGeometry;
	/** Triangles with position and normal: one side of every seam twin pair. */
	readonly portals: THREE.BufferGeometry;
}

/** sRGB inks of the lattice and cartographic fills of the volumes, tuned to the terrain relief. */
export const defaults = {
	ink: 0x302d28,
	internalInk: 0xa39b8d,
	seamInk: 0xb85c2b,
	limestone: 0xd8ccb2,
	slate: 0xaab6c0,
	sandstone: 0xc9a27a,
	umber: 0x6e5240
} as const;

/** Components per interleaved position, normal and color, and per projected ring point. */
const xyz = 3;
const uv = 2;

const inks = {
	border: new THREE.Color(defaults.ink),
	internal: new THREE.Color(defaults.internalInk),
	seam: new THREE.Color(defaults.seamInk)
};
/** Above-ground fills alternate by district so neighboring zones stay distinct. */
const aboveFills = [new THREE.Color(defaults.limestone), new THREE.Color(defaults.slate)];
const cutFill = new THREE.Color(defaults.sandstone);
const buriedFill = new THREE.Color(defaults.umber);

interface FaceBuffers {
	readonly position: number[];
	readonly normal: number[];
	readonly color: number[];
	readonly index: number[];
}

/** Builds all three buffers in one pass per complex (A8 structure cadence). */
export function buildSpaceGeometries(complexes: readonly SpaceComplex[]): SpaceGeometries {
	const lattice = emptyBuffers();
	const volumes = emptyBuffers();
	const portals = emptyBuffers();
	for (const complex of complexes) {
		appendLattice(lattice, complex);
		appendVolumes(volumes, complex);
		appendPortals(portals, complex);
	}
	return {
		lattice: toGeometry(lattice),
		volumes: toGeometry(volumes),
		portals: toGeometry(portals)
	};
}

/** Draws a twin pair at its lower face: interior and seam portals share one reversed loop. */
function appendLattice(buffers: FaceBuffers, complex: SpaceComplex): void {
	const { twin, faceRole } = complex;
	for (let face = 0; face < twin.length; face++) {
		if (twin[face] >= 0 && twin[face] < face) continue;
		const base = appendLoop(buffers, complex, face, edgeInk(faceRole[face]));
		appendOutline(buffers.index, base, buffers.position.length / xyz - base);
	}
}

/** Closes the loop of `corners` vertices starting at `base` into line pairs. */
function appendOutline(index: number[], base: number, corners: number): void {
	for (let corner = 0; corner < corners; corner++)
		index.push(base + corner, base + ((corner + 1) % corners));
}

function appendVolumes(buffers: FaceBuffers, complex: SpaceComplex): void {
	const { twin } = complex;
	for (let face = 0; face < twin.length; face++) {
		if (twin[face] < 0) appendFill(buffers, complex, face, volumeFill(complex, face));
	}
}

function appendPortals(buffers: FaceBuffers, complex: SpaceComplex): void {
	const { twin, faceRole } = complex;
	for (let face = 0; face < twin.length; face++) {
		if (faceRole[face] === FACE_ROLE_SEAM && face < twin[face]) appendFill(buffers, complex, face);
	}
}

/** Appends one face with its flat normal and triangles wound like its outward loop. */
function appendFill(
	buffers: FaceBuffers,
	complex: SpaceComplex,
	face: number,
	tint?: THREE.Color
): void {
	const base = appendLoop(buffers, complex, face, tint);
	const normal = complex.faceNormal.subarray(xyz * face, xyz * face + xyz);
	const corners = buffers.position.length / xyz - base;
	for (let corner = 0; corner < corners; corner++) buffers.normal.push(...normal);
	for (const local of triangulateFace(complex, face)) buffers.index.push(base + local);
}

/** Appends the loop's corners and returns the index of its first new vertex. */
function appendLoop(
	buffers: FaceBuffers,
	complex: SpaceComplex,
	face: number,
	tint?: THREE.Color
): number {
	const { faceStart, faceVertex, position } = complex;
	const base = buffers.position.length / xyz;
	for (let slot = faceStart[face]; slot < faceStart[face + 1]; slot++) {
		const vertex = xyz * faceVertex[slot];
		buffers.position.push(position[vertex], position[vertex + 1], position[vertex + 2]);
		if (tint) buffers.color.push(tint.r, tint.g, tint.b);
	}
	return base;
}

/**
 * Earcut on the plane of the dominant normal axis, so concave stack walls and floors stay
 * exact. Earcut emits one fixed winding, reversed here when it differs from the projected loop.
 */
function triangulateFace(complex: SpaceComplex, face: number): number[] {
	const { faceStart, faceVertex, position } = complex;
	const [u, v] = projectionAxes(complex.faceNormal, face);
	const ring: number[] = [];
	for (let slot = faceStart[face]; slot < faceStart[face + 1]; slot++)
		ring.push(position[xyz * faceVertex[slot] + u], position[xyz * faceVertex[slot] + v]);
	const triangles = Earcut.triangulate(ring);
	if (triangles.length === 0) return triangles;
	const [first, second, third] = triangles;
	const corners = [first, second, third].flatMap((corner) => ringPoint(ring, corner));
	return Math.sign(ringArea(ring)) === Math.sign(ringArea(corners))
		? triangles
		: triangles.reverse();
}

/** The two world axes kept when dropping the largest normal component. */
function projectionAxes(normals: Float64Array, face: number): readonly [number, number] {
	const [x, y, z] = normals.subarray(xyz * face, xyz * face + xyz).map(Math.abs);
	if (x >= y && x >= z) return [1, 2];
	return y >= z ? [2, 0] : [0, 1];
}

function ringPoint(ring: readonly number[], index: number): number[] {
	return [ring[uv * index], ring[uv * index + 1]];
}

/** Twice the signed shoelace area of a flat 2D ring. */
function ringArea(ring: readonly number[]): number {
	let area = 0;
	for (let i = 0, j = ring.length - uv; i < ring.length; j = i, i += uv)
		area += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
	return area;
}

function edgeInk(role: number): THREE.Color {
	if (role === FACE_ROLE_SEAM) return inks.seam;
	return role === FACE_ROLE_INTERNAL ? inks.internal : inks.border;
}

function volumeFill(complex: SpaceComplex, face: number): THREE.Color {
	const cell = complex.faceCell[face];
	const zone = complex.cellZone[cell];
	if (zone === CELL_ZONE_BURIED) return buriedFill;
	if (zone === CELL_ZONE_CUT) return cutFill;
	return aboveFills[complex.cellDistrict[cell] % aboveFills.length];
}

function emptyBuffers(): FaceBuffers {
	return { position: [], normal: [], color: [], index: [] };
}

function toGeometry(buffers: FaceBuffers): THREE.BufferGeometry {
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.position, xyz));
	if (buffers.normal.length)
		geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffers.normal, xyz));
	if (buffers.color.length)
		geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffers.color, xyz));
	geometry.setIndex(buffers.index);
	geometry.computeBoundingSphere();
	return geometry;
}
