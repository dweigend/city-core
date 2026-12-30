/** Algae columns with a gas manifold and bamboo trellises with copper cables (A9). */

import { type BufferGeometry, CylinderGeometry } from 'three/webgpu';
import type { HardwareItem } from '../../../../sim/flora/growers/hardware/hardware-types.ts';
import type { Vec2, Vec3 } from '../../../../sim/ports.ts';
import { ecoPaints } from './eco-paints.ts';
import { coordinates, type EcoAsset, ecoBar, ecoBox, ecoLathe, ecoPart } from './eco-parts.ts';

const { bamboo, copper, culture, limestone, terracotta } = ecoPaints;
const TUBE_RADIUS = 0.17;
/** Top of the stone plinth and height of the manifold above the tubes in meters. */
const PLINTH = 0.36;
const MANIFOLD = 0.24;
/** Copper ring around a tube. */
const COLLAR: readonly Vec2[] = [
	[TUBE_RADIUS * 0.9, -0.055],
	[TUBE_RADIUS * 1.24, -0.055],
	[TUBE_RADIUS * 1.24, 0.055],
	[TUBE_RADIUS * 0.9, 0.055]
];
const CABLE_STEPS = 6;

/** Three tubes of living culture on one plinth. The wall is the plane `z = 0`. */
export function algaeColumns({ width, height, depth: z }: HardwareItem): EcoAsset {
	const top = height - MANIFOLD;
	const tubes = [-1, 0, 1].map((i) => i * width * 0.34);
	const rings = [PLINTH + 0.05, (PLINTH + top) / 2, top - 0.05];
	const fittings = tubes.flatMap((x) => [
		...rings.map((y) => ecoLathe(COLLAR, [x, y, z], copper, 18)),
		ecoBar([x, top, z], [x, height, z], 0.035, copper),
		ecoBar([x, rings[1], 0], [x, rings[1], z - TUBE_RADIUS], 0.022, copper)
	]);
	const block = PLINTH - 0.06;
	const manifold: Vec3 = [tubes[2] + 0.12, height, z];
	return {
		solid: [
			...fittings,
			ecoBar([tubes[0] - 0.12, height, z], manifold, 0.045, copper),
			ecoBox([width, block, z * 1.5], [0, block / 2, z], terracotta),
			ecoBox([width * 1.06, 0.07, z * 1.62], [0, PLINTH - 0.03, z], limestone)
		],
		glass: tubes.map((x) => {
			const tube = new CylinderGeometry(TUBE_RADIUS, TUBE_RADIUS, top - PLINTH, 20, 6, true);
			// The offset gives every tube its own bubbles.
			const runs = coordinates(tube, 1).map((y) => y + x * 7);
			return ecoPart(tube.translate(x, (top + PLINTH) / 2, z), culture, { runs });
		})
	};
}

/** Ladder of culms with sagging cables that leads climbers up the wall. */
export function climbingTrellis({ width, height, depth }: HardwareItem): EcoAsset {
	const half = width / 2;
	const posts = Math.max(2, Math.round(width / 0.7) + 1);
	const rows = Math.max(1, Math.round(height / 0.85));
	const uprights = Array.from({ length: posts }, (_, i) => {
		const x = (i / (posts - 1)) * width - half;
		return ecoBar([x, 0.05, depth], [x, height, depth], 0.027, bamboo);
	});
	const rungs = Array.from({ length: rows }, (_, i) => {
		const y = ((i + 0.6) / rows) * height;
		const [x, z] = [half + 0.09, depth + 0.035];
		return ecoBar([-x, y, z], [x, y, z], 0.019, bamboo);
	});
	const anchors = [0.12, 0.92].flatMap((share) =>
		[-half, half].map((x) =>
			ecoBar([x, height * share, 0], [x, height * share, depth], 0.03, copper)
		)
	);
	const cables = Array.from({ length: Math.max(1, Math.floor(rows / 2)) }, (_, i) =>
		hangingCable(half, ((i * 2 + 1.9) / rows) * height, depth * 0.55)
	);
	return { solid: [...uprights, ...rungs, ...anchors, ...cables.flat()] };
}

/** Catenary between both edges whose sag grows with the span. */
function hangingCable(half: number, y: number, z: number): BufferGeometry[] {
	const sag = half * 0.42;
	const point = (i: number): Vec3 => {
		const t = (i / CABLE_STEPS) * 2 - 1;
		const rise = (Math.cosh(t * 1.4) - 1) / (Math.cosh(1.4) - 1);
		return [t * half, y - sag * (1 - rise), z];
	};
	return Array.from({ length: CABLE_STEPS }, (_, i) =>
		ecoBar(point(i), point(i + 1), 0.009, copper, 5)
	);
}
