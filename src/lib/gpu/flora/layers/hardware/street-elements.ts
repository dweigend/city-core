/** Sponge-city tree pits, charred benches and planted bowls (A9). */

import type { HardwareItem } from '../../../../sim/flora/growers/hardware/hardware-types.ts';
import type { Vec2, Vec3 } from '../../../../sim/ports.ts';
import { ecoPaints } from './eco-paints.ts';
import { type EcoAsset, ecoBar, ecoBox, ecoLathe } from './eco-parts.ts';
import { fernTuft, succulentRosette } from './small-greens.ts';

const { charredTimber, copper, gravel, limestone } = ecoPaints;
/** Open corner of a tree pit that takes in street water, in meters. */
const INLET = 0.22;
const SLATS = 5;
const BOWL_GREENS = 6;

/** Stone curb around a gravel bed with copper-capped inlets at the corners. */
export function treePit({ width: size, height }: HardwareItem): EcoAsset {
	const half = size / 2;
	const run = size - INLET * 2;
	const sides = [-half, half].flatMap((edge) => [
		ecoBox([run, height, 0.13], [0, height / 2, edge], limestone),
		ecoBox([0.13, height, run], [edge, height / 2, 0], limestone)
	]);
	const cap: Vec3 = [0.17, height + 0.03, 0.17];
	const caps = [-run / 2, run / 2].flatMap((end) =>
		[-half, half].flatMap((edge) => [
			ecoBox(cap, [end, height / 2, edge], copper),
			ecoBox(cap, [edge, height / 2, end], copper)
		])
	);
	return { solid: [ecoBox([size, 0.05, size], [0, 0.03, 0], gravel), ...sides, ...caps] };
}

/** Charred slats on two limestone blocks. */
export function timberBench({ width, height, depth }: HardwareItem): EcoAsset {
	const board = depth / SLATS;
	const seat = Array.from({ length: SLATS }, (_, i) => {
		const z = (i + 0.5) * board - depth / 2;
		return ecoBox([width, 0.055, board * 0.78], [0, height - 0.03, z], charredTimber);
	});
	const [legX, legHeight] = [width * 0.34, height - 0.06];
	const legs = [-legX, legX].map((x) =>
		ecoBox([0.26, legHeight, depth * 0.86], [x, legHeight / 2, 0], limestone)
	);
	const rod = ecoBar([-legX, height * 0.4, 0], [legX, height * 0.4, 0], 0.018, copper);
	return { solid: [...seat, ...legs, rod] };
}

/** Wide bowl on a turned foot, planted with rosettes and a fern. */
export function plantedBowl({ width, height }: HardwareItem, random: () => number): EcoAsset {
	const radius = width / 2;
	const soil = height - 0.05;
	const profile: readonly Vec2[] = [
		[radius * 0.52, 0],
		[radius * 0.46, 0.05],
		[radius * 0.3, height * 0.3],
		[radius * 0.42, height * 0.45],
		[radius * 0.86, height * 0.72],
		[radius, height - 0.02],
		[radius * 0.97, height],
		[radius * 0.9, height - 0.02],
		[radius * 0.86, soil],
		[0, soil + 0.02]
	];
	const paint = random() < 0.5 ? ecoPaints.terracotta : ecoPaints.rammedEarth;
	const greens = Array.from({ length: BOWL_GREENS }, (_, i) => {
		const angle = (i / BOWL_GREENS) * Math.PI * 2 + random();
		const reach = radius * 0.55;
		const at: Vec3 = [Math.cos(angle) * reach, soil, Math.sin(angle) * reach];
		const ink = i % 3 === 1 ? ecoPaints.blush : ecoPaints.succulent;
		return succulentRosette(at, radius * (0.26 + random() * 0.1), ink);
	});
	const fern = fernTuft([0, soil, 0], radius * 0.9, random, 8);
	return { solid: [ecoLathe(profile, [0, 0, 0], paint, 28), ...greens, fern] };
}
