/** Triangulates perforated panels and repairs charts that Earcut covers only in part. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';

/** Chart turns in radians, tried when the plain chart fails. */
const TURNS = [0.31, 0.83, 1.27];
/** Uncovered share of a panel that counts as rounding. */
const TOLERANCE = 1e-6;
/** Height of a pane triangle over its longest side, below which bars would cut slivers from it. */
const SLENDER = 0.02;
/** The same share for a flat triangle, which no pane may keep. */
const FLAT = 0.0005;
const ORIGIN = new Vector2();

/**
 * Returns triangles over the points of the rim, then of all holes. Earcut bridges holes along the
 * x axis and can fail when many of them have corners in one row; a turned chart has no such rows.
 */
export function panelTriangles(rim: Vector2[], holes: Vector2[][]): number[][] {
	const points = [...rim, ...holes.flat()];
	const open = holes.reduce((sum, hole) => sum + Math.abs(ShapeUtils.area(hole)), 0);
	const area = Math.abs(ShapeUtils.area(rim)) - open;
	const covered = (faces: readonly number[][]) =>
		faces.reduce((sum, face) => sum + faceArea(points, face), 0);
	const plain = ShapeUtils.triangulateShape(rim, holes);
	if (Math.abs(covered(plain) - area) <= TOLERANCE * area) return plain;
	for (const turn of TURNS) {
		const turned = (ring: Vector2[]) =>
			ring.map((point) => point.clone().rotateAround(ORIGIN, turn));
		const faces = ShapeUtils.triangulateShape(turned(rim), holes.map(turned));
		if (Math.abs(covered(faces) - area) <= TOLERANCE * area) return faces;
	}
	return plain;
}

/** Triangles of one aperture, from the first corner that leaves no flat one between aligned corners. */
export function paneTriangles(ring: readonly Vector2[]): Vector2[][] {
	const from = (start: number) => widened([...ring.slice(start), ...ring.slice(0, start)]);
	const sound = (faces: Vector2[][]) => faces.every((face) => slenderness(face) > FLAT);
	const plain = from(0);
	if (sound(plain)) return plain;
	return ring.map((_, start) => from(start)).find(sound) ?? plain;
}

/** Triangulates a ring and swaps the edges of slender triangles with their neighbors. */
function widened(ring: Vector2[]): Vector2[][] {
	const faces = ShapeUtils.triangulateShape(ring, []).map((face) => face.map((i) => ring[i]));
	for (let i = 0; i < faces.length; i++) {
		const slender = faces.filter((face) => slenderness(face) < SLENDER);
		if (!slender.some((face) => swapEdge(faces, face))) break;
	}
	return faces;
}

/** Replaces a triangle and one neighbor by the two across their other diagonal, if both grow wider. */
function swapEdge(faces: Vector2[][], face: Vector2[]): boolean {
	return face.some((start, i) => {
		const [end, apex] = [face[(i + 1) % 3], face[(i + 2) % 3]];
		const other = faces.find((item) => item !== face && item.includes(start) && item.includes(end));
		const across = other?.find((corner) => corner !== start && corner !== end);
		if (!other || !across) return false;
		const swapped = [
			[start, across, apex],
			[across, end, apex]
		];
		const least = Math.min(slenderness(face), slenderness(other));
		if (swapped.some((item) => slenderness(item) * windingOf(item, other) <= least)) return false;
		faces[faces.indexOf(face)] = swapped[0];
		faces[faces.indexOf(other)] = swapped[1];
		return true;
	});
}

/** One where two triangles turn the same way, otherwise minus one. */
function windingOf(face: readonly Vector2[], other: readonly Vector2[]): number {
	return ShapeUtils.area(face.slice()) * ShapeUtils.area(other.slice()) >= 0 ? 1 : -1;
}

/** Height of a triangle over its longest side. */
function slenderness(face: readonly Vector2[]): number {
	const longest = Math.max(...face.map((point, i) => point.distanceTo(face[(i + 1) % 3])));
	return (2 * faceArea(face, [0, 1, 2])) / longest ** 2;
}

function faceArea(points: readonly Vector2[], face: readonly number[]): number {
	return Math.abs(ShapeUtils.area(face.map((i) => points[i])));
}
