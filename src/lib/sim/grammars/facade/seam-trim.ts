/** Cuts facade meshes flush at the joints between stacked Envelopes, whatever a grammar builds. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeMesh, FacadeMeshBuffers } from './facade-types.ts';
import { type CutEdge, capJoint } from './seam-cap.ts';
import { lerpVertex, SeamStream, type SeamVertex } from './seam-stream.ts';

/** What a joint needs to know about a building. */
type SeamSource = Pick<Envelope, 'volume' | 'capRole' | 'baseRole'>;

/** Horizontal plane that keeps one side: below it for `side` 1, above it for `side` -1. */
interface CutPlane {
	readonly y: number;
	readonly side: 1 | -1;
}

/** Vertices this close to a plane in meters lie on it. */
const ON_PLANE = 1e-4;

/**
 * Removes everything above a joined top and below a joined foot, and closes the top with a flush
 * cap. Returns open buildings unchanged.
 */
export function trimSeams({ volume, capRole, baseRole }: SeamSource, mesh: FacadeMesh): FacadeMesh {
	const planes: CutPlane[] = [];
	if (capRole === 'joint') planes.push({ y: Math.fround(volume.topY), side: 1 });
	if (baseRole === 'joint') planes.push({ y: Math.fround(volume.bottomY), side: -1 });
	if (!planes.length) return mesh;
	const solid = trimStream(mesh.opaque, planes);
	if (capRole === 'joint') capJoint(solid.stream, volume, solid.cuts);
	const opaque = solid.stream.finish();
	const glass = trimStream(mesh.glass, planes).stream.finish();
	const vertices = opaque.vertexCount + glass.vertexCount;
	const triangles = opaque.triangleCount + glass.triangleCount;
	return { opaque, glass, stats: { ...mesh.stats, vertices, triangles } };
}

/** Keeps whole triangles with their shared vertices and splits those that cross a plane. */
function trimStream(source: FacadeMeshBuffers, planes: readonly CutPlane[]) {
	const stream = new SeamStream(source);
	const cuts: CutEdge[] = [];
	const { positions, indices } = source;
	const [low, high] = keptRange(planes);
	for (let i = 0; i < source.triangleCount * 3; i += 3) {
		const a = positions[indices[i] * 3 + 1];
		const b = positions[indices[i + 1] * 3 + 1];
		const c = positions[indices[i + 2] * 3 + 1];
		const [bottom, top] = [Math.min(a, b, c), Math.max(a, b, c)];
		if (bottom > high || top < low) continue;
		const corners = indices.subarray(i, i + 3);
		if (bottom >= low && top <= high) stream.keep(corners);
		else stream.polygon(cutPolygon(Array.from(corners, stream.read), planes, cuts));
	}
	return { stream, cuts };
}

/** Heights that count as kept, including the tolerance of each plane. */
function keptRange(planes: readonly CutPlane[]): readonly [low: number, high: number] {
	const limit = (side: 1 | -1) =>
		(planes.find((plane) => plane.side === side)?.y ?? side * Infinity) + side * ON_PLANE;
	return [limit(-1), limit(1)];
}

/** Clips a convex polygon and records the edges that the upper plane opens. */
function cutPolygon(
	polygon: readonly SeamVertex[],
	planes: readonly CutPlane[],
	cuts: CutEdge[]
): readonly SeamVertex[] {
	return planes.reduce((rest, plane) => {
		const { kept, edge } = clipPolygon(rest, plane);
		if (edge && plane.side === 1) cuts.push(edge);
		return kept;
	}, polygon);
}

/** Returns the kept part, or nothing where it has no area, and its new edge on the plane. */
function clipPolygon(polygon: readonly SeamVertex[], plane: CutPlane) {
	const depths = polygon.map(([, y]) => depthOf(y, plane));
	if (!depths.some((depth) => depth > 0)) return { kept: [] };
	const kept: SeamVertex[] = [];
	let start: SeamVertex | undefined;
	let end: SeamVertex | undefined;
	polygon.forEach((vertex, i) => {
		const next = (i + 1) % polygon.length;
		if (depths[i] >= 0) kept.push(vertex);
		if (depths[i] >= 0 === depths[next] >= 0) return;
		const crossing = crossingOf([vertex, polygon[next]], [depths[i], depths[next]], plane);
		kept.push(crossing);
		if (depths[i] >= 0) start = crossing;
		else end = crossing;
	});
	return { kept, edge: start && end && ([start, end] as const) };
}

/** Always interpolates outward, so both faces at an edge get the same point. */
function crossingOf(
	[a, b]: readonly [SeamVertex, SeamVertex],
	[depthA, depthB]: readonly [number, number],
	{ y }: CutPlane
): SeamVertex {
	const [inner, outer] = depthA >= 0 ? [a, b] : [b, a];
	const [near, far] = depthA >= 0 ? [depthA, depthB] : [depthB, depthA];
	return lerpVertex(inner, outer, near / (near - far), y);
}

/** Distance in meters on the kept side of a plane, zero on it. */
function depthOf(height: number, { y, side }: CutPlane): number {
	const depth = (y - height) * side;
	return Math.abs(depth) <= ON_PLANE ? 0 : depth;
}
