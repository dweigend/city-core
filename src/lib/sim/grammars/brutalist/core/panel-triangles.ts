/** Triangulates perforated panels and repairs charts that Earcut covers only in part. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';

/** Chart turns in radians, tried when the plain chart fails. */
const TURNS = [0.31, 0.83, 1.27];
/** Uncovered share of a panel that counts as rounding. */
const TOLERANCE = 1e-6;
/** Smallest pane triangle in square meters that does not count as flat. */
const MIN_PANE = 1e-7;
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
	const from = (start: number) => {
		const turned = [...ring.slice(start), ...ring.slice(0, start)];
		return ShapeUtils.triangulateShape(turned, []).map((face) => face.map((i) => turned[i]));
	};
	const plain = from(0);
	const sound = (faces: Vector2[][]) => faces.every((face) => faceArea(face, [0, 1, 2]) > MIN_PANE);
	if (sound(plain)) return plain;
	return ring.map((_, start) => from(start)).find(sound) ?? plain;
}

function faceArea(points: readonly Vector2[], face: readonly number[]): number {
	return Math.abs(ShapeUtils.area(face.map((i) => points[i])));
}
