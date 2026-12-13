/** Carves the trunk and its side valleys below the undulating plateau in relief units. */

import { lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { hashSeed } from '../seeded-random.ts';
import { drainSlopes, smoothMinimum } from './drainage-network.ts';
import { massifUplift } from './massif-uplift.ts';
import { simplex2d } from './noise-simplex-2d.ts';
import type { ValleySection } from './valley-course.ts';

type CrossSection = (x: number, z: number, section: ValleySection) => number;

/** Foot locations in mean half-widths, wall gradients in relief units per meter. */
const banks = {
	foot: [1.32, 0.54],
	wall: [0.0045, 0.011],
	floodRise: 0.018,
	dryFloor: 0.32,
	drySwell: 0.13,
	dryScale: 1400, // meters along a dry valley
	dryWidth: 48,
	rounding: 0.072, // relief fraction over which the walls merge
	lower: { span: [0, 27], gain: 0.08 },
	upper: { span: [54, 86], gain: 0.1 },
	apron: 106 // meters from the foot to the upper slope
} as const;

/** Horizontal scales in meters, outcrop gain and wall mask as fractions of relief. */
const rock = {
	warpScale: 182,
	displacement: 23,
	outcrop: 14,
	gain: 0.015,
	onset: [0.07, 0.29],
	shoulder: [0, 0.16]
} as const;

/** Evaluates fixed ground independently of the active river phase. */
export function valleyProfile(seed: number, terraces: number, roughness: number): CrossSection {
	const uplift = massifUplift(hashSeed(seed, 'terrain', 'massifs'));
	const drainage = hashSeed(seed, 'terrain', 'drainage');
	const noise = simplex2d(hashSeed(seed, 'terrain', 'rock'));
	return (x, z, section) => {
		const floor = section.basin
			? banks.dryFloor + banks.drySwell * noise(section.downstream / banks.dryScale, section.basin)
			: section.floor;
		const warp = roughness * rock.displacement * noise(x / rock.warpScale, z / rock.warpScale);
		const rise = wallRise(section, terraces, warp);
		if (rise <= banks.floodRise) return floor + rise;
		const plateau = uplift(x, z);
		const branch = drainSlopes(drainage, section, floor, plateau, roughness, warp);
		const carved = smoothMinimum(plateau, branch, banks.rounding);
		const trunk = floor + rise;
		const ground = smoothMinimum(trunk, carved, banks.rounding);
		const height = Math.max(floor + banks.floodRise, ground);
		const wall = smoothstep(height - floor, ...rock.onset);
		const mask = wall * smoothstep(plateau - height, ...rock.shoulder);
		return height + mask * roughness * rock.gain * noise(x / rock.outcrop, z / rock.outcrop);
	};
}

/** The bank facing away from the bend center narrows and steepens continuously. */
function wallRise(section: ValleySection, terraces: number, warp: number): number {
	const { lateral, basin, outer, width } = section;
	const steepness = (1 + Math.sign(lateral) * outer) / 2;
	const foot = basin ? banks.dryWidth : width * lerp(...banks.foot, steepness);
	const distance = Math.abs(lateral);
	const flood = banks.floodRise * smoothstep(distance, basin ? foot / 2 : 0, foot);
	const run = Math.max(0, distance - foot + warp * smoothstep(distance, 0, foot));
	const ramp = run * lerp(...banks.wall, steepness);
	if (basin) return flood + ramp;
	return flood + lerp(ramp, terraceRise(run), (1 - steepness) * terraces);
}

/** Two calm benches give way to a continuous uphill ramp above the last tread. */
function terraceRise(run: number): number {
	const { lower, upper, apron, wall } = banks;
	const benches =
		lower.gain * smoothstep(run, ...lower.span) + upper.gain * smoothstep(run, ...upper.span);
	return benches + Math.max(0, run - apron) * wall[0];
}
