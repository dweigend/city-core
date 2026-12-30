/** Low-poly templates of lichen, moss and tuft. The materials cut, paint and place them (A9). */

import { Float32BufferAttribute, InstancedBufferGeometry } from 'three/webgpu';
import { GOLDEN_ANGLE } from '../leaf-material.ts';

type Point = readonly [number, number, number];

/** Blades per tuft; each instance hides up to two of them. */
const BLADES = 7;
const BLADE_SEGMENTS = 5;
const SIDES = 10;
/** Reach of the polygons, whose edge midpoints then still enclose the painted unit circle. */
const OUTER = 1 / Math.cos(Math.PI / SIDES);
/** Spore stalks of one moss pad: foot on the unit dome and sideways lean of the tip. */
const SETAE: readonly { readonly foot: Point; readonly lean: number }[] = [
	{ foot: [0.08, 0.12, 0.9], lean: 0.25 },
	{ foot: [0.5, 0.2, 0.6], lean: 0.5 },
	{ foot: [-0.42, 0.26, 0.65], lean: -0.4 }
];
/** Stalk triangle, then the four faces of the capsule. */
const SETA_FACES = [0, 1, 2, 3, 4, 5, 3, 5, 6, 3, 6, 4, 4, 6, 5];

/** 30-triangle dish in the `xy` plane: a raised cup, a hollow and a lifted rim. */
export function createLichenGeometry(): InstancedBufferGeometry {
	const points: Point[] = [[0, 0, 0.55], ...ring(0.5, 0.2), ...ring(OUTER, 1)];
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
	geometry.setIndex(dishIndices());
	return geometry;
}

/**
 * Dome of 30 triangles over the unit disc with three spore capsules on stalks. Attribute `seta`
 * holds the offset from the foot in stalk lengths and the share along the stalk, `0` on the dome.
 */
export function createMossGeometry(): InstancedBufferGeometry {
	const dome: Point[] = [[0, 0, 1], ...ring(0.56, 0.8), ...ring(OUTER, 0)];
	const stalks = SETAE.map(({ foot, lean }) => ({ foot, corners: setaCorners(lean) }));
	const feet = stalks.flatMap(({ foot, corners }) => corners.map(() => foot));
	const setae = [...dome.map(() => [0, 0, 0, 0]), ...stalks.flatMap(({ corners }) => corners)];
	const faces = stalks.flatMap(({ corners }, i) =>
		SETA_FACES.map((corner) => dome.length + i * corners.length + corner)
	);
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute([...dome, ...feet].flat(), 3));
	geometry.setAttribute('seta', new Float32BufferAttribute(setae.flat(), 4));
	geometry.setIndex([...dishIndices(), ...faces]);
	return geometry;
}

/**
 * Fan of ribbons. `position` holds `(side, share along, 0)`, attribute `blade` holds
 * `(fan angle, length, spread, order)`; both are shape parameters, not coordinates.
 */
export function createTuftGeometry(): InstancedBufferGeometry {
	const row = (BLADE_SEGMENTS + 1) * 2;
	const corners = Array.from({ length: BLADES * row }, (_, i) => {
		const order = Math.floor(i / row);
		const share = (order + 0.5) / BLADES;
		return {
			position: [(i % 2) * 2 - 1, Math.floor((i % row) / 2) / BLADE_SEGMENTS, 0],
			blade: [order * GOLDEN_ANGLE, 1 - 0.4 * share, Math.sqrt(share), order]
		};
	});
	const indices = Array.from({ length: BLADES * BLADE_SEGMENTS }, (_, i) => {
		const corner = Math.floor(i / BLADE_SEGMENTS) * row + (i % BLADE_SEGMENTS) * 2;
		return [corner, corner + 1, corner + 3, corner, corner + 3, corner + 2];
	});
	const positions = corners.flatMap(({ position }) => position);
	const blades = corners.flatMap(({ blade }) => blade);
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('blade', new Float32BufferAttribute(blades, 4));
	geometry.setIndex(indices.flat());
	return geometry;
}

function ring(radius: number, height: number): Point[] {
	return Array.from({ length: SIDES }, (_, i): Point => {
		const angle = (i / SIDES) * Math.PI * 2;
		return [Math.cos(angle) * radius, Math.sin(angle) * radius, height];
	});
}

/** Center fan plus the band between the inner and the outer ring. */
function dishIndices(): number[] {
	return Array.from({ length: SIDES }, (_, i) => {
		const inner = i + 1;
		const innerNext = ((i + 1) % SIDES) + 1;
		const [outer, outerNext] = [inner + SIDES, innerNext + SIDES];
		return [0, inner, innerNext, inner, outer, outerNext, inner, outerNext, innerNext];
	}).flat();
}

/** Stalk triangle and capsule tetrahedron as `(right, up, out, share)`. */
function setaCorners(lean: number): number[][] {
	return [
		[-0.045, 0, 0, 0.05],
		[0.045, 0, 0, 0.05],
		[lean, 0.55, 0.62, 0.55],
		[lean, 0.46, 0.54, 0.7],
		[lean - 0.13, 0.7, 0.7, 0.9],
		[lean + 0.13, 0.7, 0.7, 0.9],
		[lean + 0.05, 0.88, 0.96, 1]
	];
}
