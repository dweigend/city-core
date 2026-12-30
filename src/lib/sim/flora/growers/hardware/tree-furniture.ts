/** Places a sponge pit around every tree with a bench or a planted bowl beside it. */

import { hashSeed } from '../../../seeded-random.ts';
import type { TreeSlot } from '../../contracts/surfaces.ts';
import type { HardwareItem } from './hardware-types.ts';

/** Curb and gravel around the root pit in meters, both sides together. */
const CURB = 0.5;
const PIT_HEIGHT = 0.16;
const BENCH = { width: 2.3, height: 0.46, depth: 0.5, gap: 0.42 } as const;
const BOWL = { width: 1.05, height: 0.62, depth: 1.05, gap: 0.62, shift: 0.35 } as const;

/** Pit and furniture of one tree. */
export function treeFurniture(
	{ key, position, pitRadius }: TreeSlot,
	seed: number
): HardwareItem[] {
	const size = pitRadius * 2 + CURB;
	const [x, y, z] = position;
	const treeSeed = hashSeed(seed, 'eco-hardware', key);
	const frame = { u: [1, 0, 0], w: [0, 0, 1], seed: treeSeed } as const;
	const pit: HardwareItem = {
		...frame,
		...{ kind: 'tree-pit', key: `${key}/pit`, origin: position },
		...{ width: size, height: PIT_HEIGHT, depth: size }
	};
	if (treeSeed % 2 === 0) {
		const { width, height, depth, gap } = BENCH;
		const origin = [x, y, z + size / 2 + gap] as const;
		return [pit, { ...frame, kind: 'bench', key: `${key}/bench`, origin, width, height, depth }];
	}
	const { width, height, depth, gap, shift } = BOWL;
	const origin = [x + size / 2 + gap, y, z + shift] as const;
	return [pit, { ...frame, kind: 'bowl', key: `${key}/bowl`, origin, width, height, depth }];
}
