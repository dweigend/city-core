/** Painted solids that merge into one opaque and one translucent draw (A5, A9). */

import {
	BoxGeometry,
	BufferAttribute,
	BufferGeometry,
	Color,
	CylinderGeometry,
	LatheGeometry,
	Matrix4,
	Quaternion,
	Vector2,
	Vector3
} from 'three/webgpu';
import type { Vec2, Vec3 } from '../../../../sim/ports.ts';
import type { EcoPaint } from './eco-paints.ts';

/** Attributes of every part, with their number of components. */
const LAYOUT = { position: 3, normal: 3, color: 3, craft: 3, anchor: 3 } as const;
const UP = new Vector3(0, 1, 0);

/** Opaque and translucent parts of one element. */
export interface EcoAsset {
	readonly solid: readonly BufferGeometry[];
	readonly glass?: readonly BufferGeometry[];
}

/** Optional traits of a painted part. */
interface PartTraits {
	/** Meters per vertex along grown material such as bamboo. */
	readonly runs?: Float32Array;
	/** Root of a plant, to which it withers. */
	readonly root?: Vec3;
}

/**
 * Paints a solid. Attribute `craft` holds the finish, the meters along the grain, and `1` on plants;
 * attribute `anchor` holds the point to which a plant withers.
 */
export function ecoPart(
	geometry: BufferGeometry,
	{ hex, finish }: EcoPaint,
	{ runs, root }: PartTraits = {}
): BufferGeometry {
	const { count } = geometry.getAttribute('position');
	const pigment = new Color(hex).toArray();
	const paint = new Float32Array(count * 3);
	const craft = new Float32Array(count * 3);
	const anchor = new Float32Array(count * 3);
	for (let i = 0; i < count; i++) {
		paint.set(pigment, i * 3);
		craft.set([finish, runs?.[i] ?? 0, root ? 1 : 0], i * 3);
		if (root) anchor.set(root, i * 3);
	}
	geometry.setAttribute('color', new BufferAttribute(paint, 3));
	geometry.setAttribute('craft', new BufferAttribute(craft, 3));
	geometry.setAttribute('anchor', new BufferAttribute(anchor, 3));
	return geometry;
}

/** Axis-aligned box with its center in meters. */
export function ecoBox(size: Vec3, center: Vec3, paint: EcoPaint): BufferGeometry {
	const longest = size.indexOf(Math.max(...size));
	const box = new BoxGeometry(...size);
	const runs = coordinates(box, longest);
	return ecoPart(box.translate(...center), paint, { runs });
}

/** Straight round bar between two points. */
export function ecoBar(
	from: Vec3,
	to: Vec3,
	radius: number,
	paint: EcoPaint,
	sides = 7
): BufferGeometry {
	const start = new Vector3(...from);
	const axis = new Vector3(...to).sub(start);
	const bar = new CylinderGeometry(radius, radius, axis.length(), sides);
	const runs = coordinates(bar, 1);
	const middle = start.addScaledVector(axis, 0.5);
	bar.applyQuaternion(new Quaternion().setFromUnitVectors(UP, axis.normalize()));
	return ecoPart(bar.translate(...middle.toArray()), paint, { runs });
}

/** Turned body around the y axis from `(radius, height)` pairs, bottom to top. */
export function ecoLathe(
	profile: readonly Vec2[],
	center: Vec3,
	paint: EcoPaint,
	around = 20
): BufferGeometry {
	const points = profile.map(([radius, height]) => new Vector2(radius, height));
	const body = new LatheGeometry(points, around);
	const runs = coordinates(body, 1);
	return ecoPart(body.translate(...center), paint, { runs });
}

/** One coordinate of all vertices in meters. */
export function coordinates(geometry: BufferGeometry, axis: number): Float32Array {
	const position = geometry.getAttribute('position');
	return Float32Array.from({ length: position.count }, (_, i) => position.getComponent(i, axis));
}

/** Frame of an element: `x` along it, world up, front toward `w`. Always right-handed (A9). */
export function ecoFrame(origin: Vec3, w: Vec3): Matrix4 {
	const front = new Vector3(...w).normalize();
	return new Matrix4().makeBasis(UP.clone().cross(front), UP, front).setPosition(...origin);
}

/** Moves parts in place, including the roots of their plants. */
export function placeParts(
	parts: readonly BufferGeometry[],
	frame: Matrix4
): readonly BufferGeometry[] {
	for (const part of parts) {
		part.applyMatrix4(frame);
		part.getAttribute('anchor').applyMatrix4(frame);
	}
	return parts;
}

/** Joins and disposes painted parts. Indexed and plain parts may mix. */
export function mergeEcoParts(parts: readonly BufferGeometry[]): BufferGeometry {
	const merged = new BufferGeometry();
	for (const [name, size] of Object.entries(LAYOUT)) {
		const arrays = parts.map((part) => part.getAttribute(name).array);
		const length = arrays.reduce((sum, array) => sum + array.length, 0);
		const data = new Float32Array(length);
		let offset = 0;
		for (const array of arrays) {
			data.set(array, offset);
			offset += array.length;
		}
		merged.setAttribute(name, new BufferAttribute(data, size));
	}
	merged.setIndex(new BufferAttribute(mergedIndices(parts), 1));
	for (const part of parts) part.dispose();
	return merged;
}

function mergedIndices(parts: readonly BufferGeometry[]): Uint32Array {
	const counts = parts.map((part) => part.getAttribute('position').count);
	const length = parts.reduce((sum, { index }, i) => sum + (index?.count ?? counts[i]), 0);
	const indices = new Uint32Array(length);
	let at = 0;
	let first = 0;
	for (const [i, { index }] of parts.entries()) {
		const count = index?.count ?? counts[i];
		for (let k = 0; k < count; k++) indices[at + k] = first + (index ? index.getX(k) : k);
		at += count;
		first += counts[i];
	}
	return indices;
}
