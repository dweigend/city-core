/** Shapes the opposing banks and masks rock detail over the buildable floodplain. */

import { lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { hashSeed, rng } from '../seeded-random.ts';
import { massifUplift } from './massif-uplift.ts';
import { simplex2d } from './noise-simplex-2d.ts';

type RockField = ReturnType<typeof simplex2d>;
type CrossSection = (x: number, z: number, across: number, bendOffset: number) => number;

/** Horizontal transitions in meters, vertical gains as fractions of relief. */
const banks = {
	openChance: 0.5,
	bendShare: 0.3,
	floodplain: [8, 125],
	floodRise: 0.033,
	open: { foot: 98, massifs: [73, 156], detail: [64, 112] },
	steep: { foot: 66, massifs: [0, 84], detail: [-12, 46] },
	wall: { span: [-14, 58], gain: 0.42 },
	lower: { span: [-12, 12], gain: 0.08 },
	upper: { span: [38, 64], gain: 0.1 },
	apron: { span: [82, 146], gain: 0.2 }
} as const;

/** Wavelengths and foot displacement in meters. Gains and lowland mask are dimensionless. */
const rock = {
	warpScale: 190,
	displacement: 16,
	lowland: 0.07,
	basin: { scale: 180, gain: 0.2 },
	crest: { scale: 75, gain: 0.13 },
	gully: { scale: 30, gain: 0.048 },
	outcrop: { scale: 14, gain: 0.016 },
	foldMean: 0.4 // estimated mean absolute noise, centers the two folded octaves
} as const;

/** Builds a signed valley cross section in relief units using only world-space distances. */
export function valleyProfile(seed: number, terraces: number, roughness: number): CrossSection {
	const orientation = rng(seed, 'valley-axis')() < banks.openChance ? -1 : 1;
	const mountainSeed = hashSeed(seed, 'terrain', 'massifs');
	const noise = simplex2d(seed);
	return (x, z, across, bendOffset) => {
		const lateral = orientation * (across - banks.bendShare * bendOffset);
		const bank = lateral > 0 ? banks.open : banks.steep;
		const warp = noise(x / rock.warpScale, z / rock.warpScale) * (roughness * rock.displacement);
		const distance = Math.abs(lateral) - bank.foot + warp;
		const gate = smoothstep(distance, bank.massifs[0], bank.massifs[1]);
		const mountains = gate > 0 ? gate * massifUplift(mountainSeed, x, z) : 0;
		const floodRise =
			banks.floodRise * smoothstep(Math.abs(across - bendOffset), ...banks.floodplain);
		const slope =
			lateral > 0
				? terraceRise(distance, terraces)
				: banks.wall.gain * smoothstep(distance, ...banks.wall.span);
		const shoulder = slope + mountains + floodRise;
		if (roughness === 0) return shoulder;
		const uplandMask = smoothstep(distance, bank.detail[0], bank.detail[1]);
		const strength = roughness * lerp(rock.lowland, 1, uplandMask);
		return shoulder + strength * geologicalDetail(noise, x, z);
	};
}

/** Blends two distinct bench rises and an outer apron with a continuous ramp. */
function terraceRise(distance: number, blend: number): number {
	const { lower, upper, apron } = banks;
	const total = lower.gain + upper.gain + apron.gain;
	const ramp = total * smoothstep(distance, lower.span[0], apron.span[1]);
	const benches =
		lower.gain * smoothstep(distance, ...lower.span) +
		upper.gain * smoothstep(distance, ...upper.span) +
		apron.gain * smoothstep(distance, ...apron.span);
	return lerp(ramp, benches, blend);
}

/** Opposite folds turn zero crossings into narrow ridges and gullies. */
function geologicalDetail(noise: RockField, x: number, z: number): number {
	const { basin, crest, gully, outcrop, foldMean } = rock;
	const ridge = foldMean - Math.abs(noise(x / crest.scale, z / crest.scale));
	const incision = Math.abs(noise(x / gully.scale, z / gully.scale)) - foldMean;
	return (
		basin.gain * noise(x / basin.scale, z / basin.scale) +
		crest.gain * ridge +
		gully.gain * incision +
		outcrop.gain * noise(x / outcrop.scale, z / outcrop.scale)
	);
}
