/** Soil beds inside printed curbs, and the solar pergola (A9). */

import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';
import { SOIL_DEPTH, surfaceToWorld } from '../../../../sim/flora/contracts/surfaces.ts';
import type {
	HardwareItem,
	PlantingBed
} from '../../../../sim/flora/growers/hardware/hardware-types.ts';
import type { RimSegment } from '../../../../sim/flora/surfaces/free-cells.ts';
import type { Vec2, Vec3 } from '../../../../sim/ports.ts';
import { hashSeed } from '../../../../sim/seeded-random.ts';
import { type EcoPaint, ecoPaints } from './eco-paints.ts';
import { type EcoAsset, ecoBox, ecoFrame, ecoPart, placeParts } from './eco-parts.ts';

const { charredTimber, copper, solarGlass } = ecoPaints;
/** Curb height above the deck and overlap of two curbs at a corner in meters. */
const CURB_HEIGHT = 0.27;
const CORNER = 0.045;
/** Printed ribs: distance, depth and samples per rib, and the wall thickness in meters. */
const RIB = { pitch: 0.2, depth: 0.028, samples: 5 } as const;
const HALF_WALL = 0.045;
/** Cross section of a curb with a rounded lip: side in half walls and depth below the top. */
const LIP: readonly Vec2[] = [
	[-1, CURB_HEIGHT],
	[-1, 0.05],
	[-0.75, 0.012],
	[0, 0],
	[0.75, 0.012],
	[1, 0.05],
	[1, CURB_HEIGHT]
];
/** Distance of the solar leaves in meters and their tilt in radians. */
const LEAF_PITCH = 0.52;
const LEAF_TILT = -0.42;

/** Soil slabs and curbs of one deck in world meters. */
export function plantingBed({ deck, cells, rim }: PlantingBed): readonly BufferGeometry[] {
	const isTerracotta = hashSeed(0, 'bed-paint', deck.building) % 2 === 0;
	const paint = isTerracotta ? ecoPaints.terracotta : ecoPaints.rammedEarth;
	const slabs = cells.flatMap(({ u0, v0, u1, v1 }) => {
		const slab = ecoBox([u1 - u0, SOIL_DEPTH, v1 - v0], [0, 0, 0], ecoPaints.biochar);
		const center = surfaceToWorld(deck, (u0 + u1) / 2, (v0 + v1) / 2, SOIL_DEPTH / 2);
		return placeParts([slab], ecoFrame(center, deck.v));
	});
	const curbs = rim.flatMap(({ start, end, inward }: RimSegment) => {
		const length = Math.hypot(end[0] - start[0], end[1] - start[1]) + CORNER * 2;
		const middle = surfaceToWorld(deck, (start[0] + end[0]) / 2, (start[1] + end[1]) / 2, 0);
		const toSoil = [0, 1, 2].map((k) => deck.u[k] * inward[0] + deck.v[k] * inward[1]);
		const [x, y, z] = toSoil;
		return placeParts([ribbedCurb(length, paint)], ecoFrame(middle, [x, y, z]));
	});
	return [...slabs, ...curbs];
}

/** Open frame of charred beams with tilted leaves of translucent solar glass. */
export function solarPergola({ width, height, depth }: HardwareItem): EcoAsset {
	const [halfX, halfZ] = [width / 2, depth / 2];
	const posts = [-halfX, halfX].flatMap((x) =>
		[-halfZ, halfZ].flatMap((z) => [
			ecoBox([0.13, height, 0.13], [x, height / 2, z], charredTimber),
			ecoBox([0.2, 0.1, 0.2], [x, 0.05, z], copper)
		])
	);
	const beams = [-halfZ, halfZ].map((z) =>
		ecoBox([width + 0.7, 0.2, 0.1], [0, height + 0.08, z], charredTimber)
	);
	const count = Math.max(4, Math.round(width / LEAF_PITCH));
	const ribs = Array.from({ length: count + 1 }, (_, i) => {
		const center: Vec3 = [(i / count - 0.5) * width, height + 0.23, 0];
		return ecoBox([0.055, 0.12, depth + 0.6], center, charredTimber);
	});
	const leaves = Array.from({ length: count }, (_, i) => {
		const leaf = ecoBox([(width / count) * 0.98, 0.018, depth + 0.4], [0, 0, 0], solarGlass);
		const x = ((i + 0.5) / count - 0.5) * width;
		return leaf.rotateZ(LEAF_TILT).translate(x, height + 0.42, 0);
	});
	return { solid: [...posts, ...beams, ...ribs], glass: leaves };
}

/** Printed trough wall along `x` around the origin, ribbed on the side that faces `-z`. */
function ribbedCurb(length: number, paint: EcoPaint): BufferGeometry {
	const steps = Math.max(2, Math.ceil((length / RIB.pitch) * RIB.samples));
	const row = LIP.length;
	const positions = Array.from({ length: (steps + 1) * row }, (_, i) => {
		const x = (Math.floor(i / row) / steps) * length;
		const [side, below] = LIP[i % row];
		const rib = side < 0 ? Math.abs(Math.sin((x / RIB.pitch) * Math.PI)) * RIB.depth : 0;
		return [x - length / 2, CURB_HEIGHT - below, side * HALF_WALL - rib];
	});
	const indices = Array.from({ length: steps * (row - 1) }, (_, i) => {
		const corner = Math.floor(i / (row - 1)) * row + (i % (row - 1));
		return [corner, corner + 1, corner + row, corner + 1, corner + row + 1, corner + row];
	});
	const curb = new BufferGeometry();
	curb.setAttribute('position', new Float32BufferAttribute(positions.flat(), 3));
	curb.setIndex(indices.flat());
	curb.computeVertexNormals();
	return ecoPart(curb, paint);
}
