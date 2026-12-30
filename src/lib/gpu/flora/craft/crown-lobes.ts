/** Sculpted crowns of overlapping foliage pads for street trees, 90 triangles each (A9). */

import {
	Float32BufferAttribute,
	InstancedBufferGeometry,
	MathUtils,
	Quaternion,
	Vector3
} from 'three/webgpu';

/** Silhouettes: a tall cloud of round puffs, or a low parasol of flat pads. */
export type CrownForm = 'puff' | 'dome';

/** Flattened ball in units of the crown radius that faces away from the crown heart. */
interface Pad {
	readonly center: Vector3;
	readonly radii: Vector3;
	/** Direction of the closed end; the open end stays hidden inside the crown. */
	readonly axis: Vector3;
}

const SIDES = 5;
/** Angles of the two vertex rings of a pad from its axis in radians. */
const RING_ANGLES = [1.02, 2.1] as const;
const PAD_VERTICES = SIDES * RING_ANGLES.length + 1;
/** Clearance from other pads, in pad radii, from which a point counts as a free crest. */
const CREST_CLEARANCE = 0.45;
const UP = new Vector3(0, 1, 0);

const crowns: Readonly<Record<CrownForm, readonly Pad[]>> = {
	puff: [pad(0.04, 0.74, 0.02, 0.44, 0.84), ...padRing(0.52, [0.34, 0.5], 0.45, 0.84)],
	dome: [pad(-0.05, 0.5, 0.03, 0.6, 0.62), ...padRing(0.58, [0.28, 0.36], 0.46, 0.6)]
};

/**
 * Builds a crown of about unit radius that stands on y = 0. Attribute `lobe` holds motif
 * coordinates on the pad (`xy`, in crown radii), the crest factor (`z`, `0` in a crease and `1` on
 * a free crest) and a stable random value of the pad (`w`).
 */
export function createCrownGeometry(form: CrownForm): InstancedBufferGeometry {
	const positions: number[] = [];
	const normals: number[] = [];
	const lobes: number[] = [];
	const pads = crowns[form];
	for (const [order, entry] of pads.entries()) {
		const others = pads.filter((candidate) => candidate !== entry);
		for (const direction of padDirections(entry.axis, order)) {
			const position = direction.clone().multiply(entry.radii).add(entry.center);
			positions.push(...position);
			normals.push(...direction.clone().divide(entry.radii).normalize());
			lobes.push(...unroll(direction, entry), crestAt(position, others), (order * 0.618 + 0.2) % 1);
		}
	}
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
	geometry.setAttribute('lobe', new Float32BufferAttribute(lobes, 4));
	geometry.setIndex(pads.flatMap((_, order) => padIndices(order * PAD_VERTICES)));
	return geometry;
}

/** Pole and two staggered rings on the unit ball, turned toward the pad axis. */
function padDirections(axis: Vector3, order: number): Vector3[] {
	const turn = new Quaternion().setFromUnitVectors(UP, axis);
	const rings = RING_ANGLES.flatMap((polar, ring) =>
		Array.from({ length: SIDES }, (_, i) => {
			const angle = ((i + ring * 0.5 + order * 0.37) / SIDES) * Math.PI * 2;
			return new Vector3().setFromSphericalCoords(1, polar, angle);
		})
	);
	return [UP.clone(), ...rings].map((direction) => direction.applyQuaternion(turn));
}

/** Fan around the pole and one band, wound outward. */
function padIndices(pole: number): number[] {
	return Array.from({ length: SIDES }, (_, i) => {
		const upper = pole + 1 + i;
		const upperNext = pole + 1 + ((i + 1) % SIDES);
		const [lower, lowerNext] = [upper + SIDES, upperNext + SIDES];
		return [pole, upper, upperNext, upper, lower, upperNext, lower, lowerNext, upperNext];
	}).flat();
}

/** Azimuthal map around the pad axis. Its seam lies behind the open end. */
function unroll(direction: Vector3, { axis, radii }: Pad): readonly [number, number] {
	const east = new Vector3(axis.z + 1e-3, 0, -axis.x).normalize();
	const north = axis.clone().cross(east);
	const [x, y] = [direction.dot(east), direction.dot(north)];
	const stretch = (direction.angleTo(axis) * radii.x) / Math.max(1e-4, Math.hypot(x, y));
	return [x * stretch, y * stretch];
}

function crestAt(position: Vector3, others: readonly Pad[]): number {
	const clearances = others.map(
		({ center, radii }) => position.clone().sub(center).divide(radii).length() - 1
	);
	return MathUtils.clamp(Math.min(...clearances) / CREST_CLEARANCE, 0, 1);
}

function pad(x: number, y: number, z: number, radius: number, flatness: number): Pad {
	return {
		center: new Vector3(x, y, z),
		radii: new Vector3(radius, radius * flatness, radius),
		axis: new Vector3(x, 0.45, z).normalize()
	};
}

/** Five pads whose heights alternate between the two given levels. */
function padRing(
	reach: number,
	heights: readonly [number, number],
	radius: number,
	flatness: number
): Pad[] {
	return Array.from({ length: 5 }, (_, i) => {
		const angle = 0.3 + (i / 5) * Math.PI * 2;
		const swell = radius * (1 + 0.12 * Math.sin(i * 2.4));
		return pad(Math.cos(angle) * reach, heights[i % 2], Math.sin(angle) * reach, swell, flatness);
	});
}
