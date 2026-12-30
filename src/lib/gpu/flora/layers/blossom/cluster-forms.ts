/**
 * Branching patterns of six inflorescences as tables of stalks. Positions are shares of the cluster
 * radius across the axis and of the cluster length along it (A9).
 */

import type { SpeciesId } from '../../../../sim/flora/contracts/species-types.ts';
import type { Vec3 } from '../../../../sim/ports.ts';
import { GOLDEN_ANGLE } from '../leaf-material.ts';

/** Organs per cluster; each one sits at the end of its own pedicel. */
export const STATIONS = 11;
/** Stalks of the main axis that carry no organ. */
export const AXIS_STALKS = 6;
/** `floret` opens and may fruit, `beads` is a closed fertile head, `bract` a papery strap. */
export const ORGANS = { floret: 0, beads: 1, bract: 2, pod: 3 } as const;

/** A stalk from `start` to `end`, as `(side, along the axis, outward)`. */
export interface Stalk {
	readonly start: Vec3;
	readonly end: Vec3;
	/** Organ radius as a share of the cluster radius; `0` on the main axis. */
	readonly size: number;
	readonly organ: keyof typeof ORGANS;
}

/** Stalks of every pattern in table order: `STATIONS` pedicels, then `AXIS_STALKS` axis stalks. */
export const clusterForms = {
	blauregen: wisteria(),
	kletterhortensie: hydrangea(),
	'wilder-wein': creeperBerries(),
	sedum: umbel([1, 4, 6], 0.92, 0.3),
	'stadt-linde': linden(),
	dachstrauch: umbel([2, 4, 5], 0.8, 0.42)
} as const satisfies Partial<Record<SpeciesId, readonly Stalk[]>>;

/** Loose at the top, fullest a third down and tapering to a tip of small buds. */
function wisteria(): Stalk[] {
	const pedicels = Array.from({ length: STATIONS }, (_, i): Stalk => {
		const along = (i + 0.6) / STATIONS;
		const fullness = Math.sin(Math.PI * Math.min(1, 0.32 + along * 0.66)) ** 0.8;
		return {
			start: [0, along * 0.9, 0],
			end: around(i * GOLDEN_ANGLE, 0.7 * fullness, along),
			size: 0.34 + 0.42 * fullness,
			organ: i % 4 === 1 ? 'pod' : 'floret'
		};
	});
	return [...pedicels, ...mainAxis([0, 0.98, 0])];
}

/** Three fertile domes of beads inside a ring of eight sterile four-petal florets. */
function hydrangea(): Stalk[] {
	const start: Vec3 = [0, 0.35, 0];
	const beads = Array.from({ length: 3 }, (_, i): Stalk => {
		const end = around((i / 3) * Math.PI * 2, 0.27, 0.74);
		return { start, end, size: 0.36, organ: 'beads' };
	});
	const sterile = Array.from({ length: 8 }, (_, i): Stalk => {
		const end = around(((i + 0.3) / 8) * Math.PI * 2, 0.86, i % 2 === 0 ? 0.68 : 0.56);
		return { start, end, size: 0.35, organ: 'floret' };
	});
	return [...beads, ...sterile, ...mainAxis(start)];
}

/** Four forks with 3, 3, 3 and 2 berries of different size on a short main axis. */
function creeperBerries(): Stalk[] {
	const top: Vec3 = [0, 0.12, 0];
	const middle: Vec3 = [0, 0.46, 0];
	const forks = [
		{ from: top, node: around(0.4, 0.62, 0.34), berries: 3 },
		{ from: top, node: around(3.3, 0.6, 0.44), berries: 3 },
		{ from: middle, node: around(1.7, 0.4, 0.72), berries: 3 },
		{ from: middle, node: around(5, 0.5, 0.68), berries: 2 }
	];
	const pedicels = forks.flatMap(({ node, berries }, fork) =>
		Array.from({ length: berries }, (_, i): Stalk => {
			const offset = around((i / berries) * Math.PI * 2 + fork * 1.1, 0.42, 0.13 + 0.05 * i);
			const end: Vec3 = [node[0] + offset[0], node[1] + offset[1], node[2] + offset[2]];
			return { start: node, end, size: 0.27 + 0.07 * ((i + fork) % 3), organ: 'floret' };
		})
	);
	const branches = forks.map(({ from, node }) => bareStalk(from, node));
	return [...pedicels, bareStalk([0, 0, 0], top), bareStalk(top, middle), ...branches];
}

/** Flat to domed head with the given organs per ring, starting in the center. */
function umbel(rings: readonly number[], reach: number, size: number): Stalk[] {
	const start: Vec3 = [0, 0.4, 0];
	const pedicels = rings.flatMap((count, ring) => {
		const heart = count > 1 && ring === 0 ? 0.2 : 0;
		const radius = (reach * ring) / (rings.length - 1) + heart;
		return Array.from({ length: count }, (_, i): Stalk => {
			const angle = ((i + ring * 0.37) / count) * Math.PI * 2;
			const end = around(angle, radius, 0.98 - 0.32 * radius * radius);
			return { start, end, size: size * (1 - 0.12 * ring), organ: 'floret' };
		});
	});
	return [...pedicels, ...mainAxis(start)];
}

/** Papery strap bract that carries a loose drooping cyme. */
function linden(): Stalk[] {
	const start: Vec3 = [0, 0.45, 0.05];
	const bract: Stalk = {
		...{ start: [0, 0.02, 0], end: [0.12, 0.42, -0.1] },
		...{ size: 0.72, organ: 'bract' }
	};
	const florets = Array.from({ length: STATIONS - 1 }, (_, i): Stalk => {
		const reach = 0.3 + 0.62 * (((i * 5) % 10) / 9);
		const end = around(i * GOLDEN_ANGLE, reach, 0.98 - 0.28 * reach);
		return { start, end, size: 0.29, organ: 'floret' };
	});
	return [bract, ...florets, ...mainAxis(start)];
}

/** Stalks from the attachment to `end`. */
function mainAxis([x, y, z]: Vec3): Stalk[] {
	const at = (step: number): Vec3 => {
		const share = step / AXIS_STALKS;
		return [x * share, y * share, z * share];
	};
	return Array.from({ length: AXIS_STALKS }, (_, i) => bareStalk(at(i), at(i + 1)));
}

function around(angle: number, radius: number, along: number): Vec3 {
	return [Math.cos(angle) * radius, along, Math.sin(angle) * radius];
}

function bareStalk(start: Vec3, end: Vec3): Stalk {
	return { start, end, size: 0, organ: 'floret' };
}
