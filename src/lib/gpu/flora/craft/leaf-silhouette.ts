/**
 * Leaf clusters with species silhouettes: a fan of ten triangles per leaf whose rim comes from a
 * shape table. Every vertex starts at the petiole, so a shrinking leaf ends there (A9, B5).
 */

import { attribute, float, int, select, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { Float32BufferAttribute, InstancedBufferGeometry, type Node, Vector2 } from 'three/webgpu';
import { SPECIES_IDS, type SpeciesId } from '../../../sim/flora/contracts/species-types.ts';

type Scalar = Node<'float'>;
type Direction = Node<'vec3'>;
type Point = readonly [number, number];
/** Right half of an outline from the petiole up, without petiole and tip. */
type HalfOutline = readonly [Point, Point, Point, Point];

const RIM_POINTS = 10;
const BLADE_CENTER = [0, 0.42] as const;
/** Rise of the blade halves above the midrib and sag of the tip, in leaf lengths. */
const CREASE = 0.3;
const SAG = 0.16;

/** Pose of one leaf in world axes. */
export interface LeafPose {
	/** Attachment to the stem. A leaf of size zero collapses onto it. */
	readonly petiole: Direction;
	/** Unit directions from the petiole to the tip, across the blade and out of its upper side. */
	readonly axis: Direction;
	readonly across: Direction;
	readonly face: Direction;
	/** Leaf length in meters. */
	readonly size: Scalar;
}

/** Vertex position of a leaf and its painting coordinates. */
export interface LeafSurface {
	readonly position: Direction;
	/** World normal with a crease along the midrib. */
	readonly normal: Direction;
	/**
	 * Interpolated blade position in leaf lengths, `x` across and `y` from petiole to tip, and the
	 * distance share from the blade center to the rim in `z`.
	 */
	readonly at: Node<'vec3'>;
}

const OVAL: HalfOutline = [
	[0.16, 0.16],
	[0.3, 0.46],
	[0.29, 0.74],
	[0.15, 0.94]
];

/** Lobed ivy, palmate creeper, slender wisteria leaflet, heart-shaped hydrangea, linden, birch. */
const OUTLINES: Partial<Record<SpeciesId, HalfOutline>> = {
	efeu: [
		[0.44, 0.04],
		[0.29, 0.33],
		[0.53, 0.56],
		[0.2, 0.62]
	],
	'wilder-wein': [
		[0.5, 0.0],
		[0.17, 0.27],
		[0.64, 0.62],
		[0.17, 0.53]
	],
	blauregen: [
		[0.13, 0.16],
		[0.22, 0.42],
		[0.19, 0.7],
		[0.09, 0.89]
	],
	kletterhortensie: [
		[0.34, 0.04],
		[0.46, 0.34],
		[0.36, 0.66],
		[0.14, 0.88]
	],
	'stadt-linde': [
		[0.38, -0.05],
		[0.52, 0.28],
		[0.39, 0.62],
		[0.12, 0.85]
	],
	birke: [
		[0.3, 0.14],
		[0.37, 0.38],
		[0.22, 0.67],
		[0.07, 0.88]
	]
};

/** `leaves` leaves per instance. Attribute `leaf` holds `(rim point or -1, leaf number)`. */
export function createLeafGeometry(leaves: number): InstancedBufferGeometry {
	const vertices: number[] = [];
	const indices: number[] = [];
	for (let leaf = 0; leaf < leaves; leaf++) {
		const center = leaf * (RIM_POINTS + 1);
		vertices.push(-1, leaf);
		for (let i = 0; i < RIM_POINTS; i++) {
			vertices.push(i, leaf);
			indices.push(center, center + 1 + i, center + 1 + ((i + 1) % RIM_POINTS));
		}
	}
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('leaf', new Float32BufferAttribute(vertices, 2));
	// The shader places all vertices, but three.js still counts them through `position`.
	const unused = new Float32Array((vertices.length / 2) * 3);
	geometry.setAttribute('position', new Float32BufferAttribute(unused, 3));
	geometry.setIndex(indices);
	return geometry;
}

/** Number of the current leaf within its cluster. */
export function leafNumber(): Scalar {
	return attribute<'vec2'>('leaf', 'vec2').y;
}

/** Places the current vertex of a `createLeafGeometry` cluster. `species` is a catalog index. */
export function leafSurface(pose: LeafPose, species: Scalar): LeafSurface {
	const point = attribute<'vec2'>('leaf', 'vec2').x;
	const isRim = point.greaterThan(-0.5);
	const slot = int(species.mul(RIM_POINTS).add(point.max(0)).add(0.5));
	const blade = select(isRim, outlineTable().element(slot), vec2(...BLADE_CENTER)).toVar();
	const lift = blade.x.abs().mul(CREASE).sub(blade.y.mul(blade.y).mul(SAG));
	const offset = pose.axis.mul(blade.y).add(pose.across.mul(blade.x)).add(pose.face.mul(lift));
	return {
		position: pose.petiole.add(offset.mul(pose.size)),
		normal: pose.face.sub(pose.across.mul(blade.x.mul(1.1))).add(pose.axis.mul(0.12)),
		at: varying(vec3(blade, select(isRim, float(1), float(0))))
	};
}

function outlineTable() {
	return uniformArray<'vec2'>(
		SPECIES_IDS.flatMap((species) => closedOutline(OUTLINES[species] ?? OVAL)),
		'vec2'
	);
}

/** Counterclockwise outline: petiole, right half, tip, mirrored left half. */
function closedOutline(half: HalfOutline): Vector2[] {
	const right = half.map(([x, y]) => new Vector2(x, y));
	const left = half.map(([x, y]) => new Vector2(-x, y)).reverse();
	return [new Vector2(0, 0), ...right, new Vector2(0, 1), ...left];
}
