/** Sedum mat of overlapping fleshy rosettes on the unit disc, one instanced template (A9). */

import {
	Euler,
	Float32BufferAttribute,
	InstancedBufferGeometry,
	Matrix4,
	Quaternion,
	Vector3
} from 'three/webgpu';
import { GOLDEN_ANGLE } from '../leaf-material.ts';

const ROSETTES = 14;
/** Rosette radius in shares of the mat radius, and height of the mat center. */
const ROSETTE_RADIUS = 0.36;
const MAT_RISE = 0.34;
/** Fleshy leaf whorls from the outside in, in shares of the rosette radius. */
const WHORLS = [
	{ leaves: 7, reach: 1, tip: 0.34, width: 0.4, base: 0.1 },
	{ leaves: 5, reach: 0.62, tip: 0.68, width: 0.3, base: 0.22 }
] as const;

type Triangle = readonly [Vector3, Vector3, Vector3];

interface RosettePose {
	readonly matrix: Matrix4;
	readonly turn: Quaternion;
	readonly tone: number;
}

/**
 * Mat of about unit radius that stands on y = 0. Attribute `rosette` holds the distance from the
 * rosette heart and the random tone of the rosette, both in [0, 1].
 */
export function createSedumGeometry(): InstancedBufferGeometry {
	const leaves = WHORLS.flatMap((_, whorl) => whorlTriangles(whorl));
	const positions: number[] = [];
	const normals: number[] = [];
	const rosettes: number[] = [];
	for (let i = 0; i < ROSETTES; i++) {
		const { matrix, turn, tone } = rosettePose(i);
		for (const triangle of leaves) {
			const placed = triangle.map((corner) => corner.clone().applyMatrix4(matrix));
			const normal = facetNormal(triangle).applyQuaternion(turn).toArray();
			// The bend follows a power of the height, which must not be negative.
			positions.push(...placed.flatMap(({ x, y, z }) => [x, Math.max(0, y), z]));
			normals.push(...normal, ...normal, ...normal);
			rosettes.push(...triangle.flatMap(({ x, z }) => [Math.hypot(x, z), tone]));
		}
	}
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
	geometry.setAttribute('rosette', new Float32BufferAttribute(rosettes, 2));
	return geometry;
}

/** Two triangles per leaf, folded along the midrib and facing up. */
function whorlTriangles(whorl: number): Triangle[] {
	const { leaves, reach, tip, width, base } = WHORLS[whorl];
	return Array.from({ length: leaves }, (_, i): Triangle[] => {
		const angle = ((i + whorl * 0.5) / leaves) * Math.PI * 2;
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		const at = (along: number, across: number, height: number) =>
			new Vector3(cos * along - sin * across, height, sin * along + cos * across);
		const root = at(0, 0, base);
		const point = at(reach, 0, tip);
		return [
			[root, point, at(reach * 0.6, -width, tip * 0.95)],
			[root, at(reach * 0.6, width, tip * 0.95), point]
		];
	}).flat();
}

/** Rosettes on a sunflower spiral that shrink and lean outward toward the rim of the mat. */
function rosettePose(index: number): RosettePose {
	const reach = Math.sqrt((index + 0.4) / ROSETTES);
	const angle = index * GOLDEN_ANGLE;
	const spread = reach * (1 - ROSETTE_RADIUS * 0.6);
	const [x, z] = [Math.cos(angle) * spread, Math.sin(angle) * spread];
	const turn = new Quaternion().setFromEuler(new Euler(0.5 * reach, Math.atan2(x, z), 0, 'YXZ'));
	const radius = ROSETTE_RADIUS * (1.12 - 0.35 * reach) * (0.86 + 0.28 * ((index * 0.37) % 1));
	const center = new Vector3(x, MAT_RISE * (1 - reach ** 2) + 0.04, z);
	return {
		matrix: new Matrix4().compose(center, turn, new Vector3(radius, radius * 1.15, radius)),
		turn,
		tone: (index * 0.618) % 1
	};
}

function facetNormal([a, b, c]: Triangle): Vector3 {
	return b.clone().sub(a).cross(c.clone().sub(a)).normalize();
}
