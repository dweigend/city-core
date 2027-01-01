/** Closes the cut top of a facade mesh: the deck of the volume and everything cut in front of it. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import type { EnvelopeVolume } from '../../envelope/envelope-volume.ts';
import { contains } from '../../grid/planar-geometry.ts';
import type { Vec2 } from '../../ports.ts';
import { MaterialRole as Role } from './facade-types.ts';
import type { SeamStream, SeamVertex } from './seam-stream.ts';

/** Edge that a cut opens, in the winding of the face below it. */
export type CutEdge = readonly [start: SeamVertex, end: SeamVertex];

/** Share of the deck from which existing faces count as a complete cap. */
const COVERED = 0.98;
/** Height tolerance, and the smallest area in square meters worth a face. */
const LEVEL = 1e-3;
const MIN_AREA = 1e-5;
/** Points per meter that tell the ends of cut edges apart. */
const GRID = 1e3;
/** Distance in meters by which an outline may leave another one without an own face. */
const SLACK = 0.01;

/** Outline that may need a face, with its area in square meters and its material. */
interface CapRing {
	readonly ring: readonly Vec2[];
	readonly area: number;
	readonly meta: readonly number[];
}

/** Adds the missing cap faces at the top of `volume` to the cut stream. */
export function capJoint(
	stream: SeamStream,
	volume: EnvelopeVolume,
	cuts: readonly CutEdge[]
): void {
	const y = Math.fround(volume.topY);
	const { area, meta } = existingCap(stream, y);
	const decks = volume.tiers
		.filter(({ topY, openTop }) => !openTop && Math.abs(topY - volume.topY) < LEVEL)
		.map(({ ring, profile }) => profile?.at(-1)?.ring ?? ring)
		.map((ring) => ({ ring, area: -ShapeUtils.area(vectors(ring)), meta }));
	// Loops around a solid have a positive XZ area, those of cavities a negative one.
	const solids = cutLoops(cuts)
		.map((loop) => ({ ring: loop.map(([x, , z]): Vec2 => [x, z]), meta: loop[0].slice(8) }))
		.map((loop): CapRing => ({ ...loop, area: ShapeUtils.area(vectors(loop.ring)) }))
		.filter((loop) => loop.area > MIN_AREA);
	const isCapped = area >= decks.reduce((sum, deck) => sum + deck.area, 0) * COVERED;
	const closed = isCapped ? decks.map(({ ring }) => ring) : [];
	const open = isCapped ? solids : [...decks, ...solids];
	// Larger outlines come first, so those inside them need no second face.
	for (const { ring, meta } of open.toSorted((a, b) => b.area - a.area)) {
		if (closed.some((outer) => isWithin(ring, outer))) continue;
		fill(stream, ring, y, meta);
		closed.push(ring);
	}
}

/** True when every corner lies inside `outer` or within `SLACK` of its border. */
function isWithin(ring: readonly Vec2[], outer: readonly Vec2[]): boolean {
	return ring.every(([x, z]) =>
		[-SLACK, SLACK].some((dx) => [-SLACK, SLACK].some((dz) => contains(outer, [x + dx, z + dz])))
	);
}

/** Area of the faces that already lie at the top, and the material of the largest. */
function existingCap(stream: SeamStream, y: number) {
	const { positions, normals, matMeta, indices, vertexCount } = stream.finish();
	let [area, largest, source] = [0, 0, -1];
	for (let i = 0; i < indices.length; i += 3) {
		const corners = Array.from(indices.subarray(i, i + 3));
		const isLevel = corners.every((index) => Math.abs(positions[index * 3 + 1] - y) < LEVEL);
		if (!isLevel || normals[corners[0] * 3 + 1] < 0.5) continue;
		const face = corners.map(
			(index) => new Vector2(positions[index * 3], positions[index * 3 + 2])
		);
		const size = Math.abs(ShapeUtils.area(face));
		area += size;
		if (size <= largest) continue;
		[largest, source] = [size, corners[0]];
	}
	for (let i = 0; source < 0 && i < vertexCount; i++) if (matMeta[i * 4] === Role.roof) source = i;
	const meta = source < 0 ? [Role.roof, 0, 0, 1] : matMeta.slice(source * 4, source * 4 + 4);
	return { area, meta: Array.from(meta) };
}

/** Chains cut edges into closed loops. Open chains belong to single sheets and are left out. */
function cutLoops(cuts: readonly CutEdge[]): SeamVertex[][] {
	const edges = new Map<string, CutEdge[]>();
	for (const edge of cuts) {
		const [start, end] = edge.map(keyOf);
		if (start !== end) edges.set(start, [...(edges.get(start) ?? []), edge]);
	}
	return [...edges.keys()].flatMap((key) => {
		const loop = takeLoop(edges, key);
		return loop ? [loop] : [];
	});
}

/** Removes one closed chain from `edges`, or an open one without returning it. */
function takeLoop(edges: ReadonlyMap<string, CutEdge[]>, first: string): SeamVertex[] | undefined {
	const loop: SeamVertex[] = [];
	let edge = edges.get(first)?.pop();
	while (edge) {
		loop.push(edge[0]);
		const key = keyOf(edge[1]);
		if (key === first) return loop.length > 2 ? loop : undefined;
		edge = edges.get(key)?.pop();
	}
	return undefined;
}

function keyOf([x, , z]: SeamVertex): string {
	return `${Math.round(x * GRID)}/${Math.round(z * GRID)}`;
}

/** Fills a ring with triangles that face up. */
function fill(stream: SeamStream, ring: readonly Vec2[], y: number, meta: readonly number[]): void {
	const points = vectors(ring);
	for (const face of ShapeUtils.triangulateShape(points, [])) {
		// A positive XZ area faces down, because X × Z points to -Y.
		const isDown = ShapeUtils.area(face.map((index) => points[index])) > 0;
		const corners = (isDown ? face.toReversed() : face).map((index) => ring[index]);
		stream.polygon(corners.map(([x, z]) => [x, y, z, 0, 1, 0, x, z, ...meta]));
	}
}

function vectors(ring: readonly Vec2[]): Vector2[] {
	return ring.map(([x, z]) => new Vector2(x, z));
}
