/** Grows grasses and wall ferns in damp joints and sill cracks, each on its own spring. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Vec3 } from '../../../ports.ts';
import { rng } from '../../../seeded-random.ts';
import { masonryToWorld, type WallSurface } from '../../contracts/surfaces.ts';
import type { PioneerFounder, TuftSite, TuftSpring } from './pioneer-types.ts';
import { OPENING_GAP, type WallMicrosites } from './wall-microsites.ts';

const ROOT_RADIUS = 0.02;
/** Depth in meters that a blade tip may dip behind the masonry plane. */
const WALL_TOLERANCE = 0.02;
/** Ferns prefer light below this value; brighter cracks carry mostly grass. */
const FERN_LIGHT = 0.62;
const FERN = { length: 0.3, spread: 0.42, droop: 0.2 } as const;
const GRASS = { length: 0.38, spread: 0.32, droop: 0.26 } as const;
/** Largest tip deflection and deflection at wind strength 1, as shares of the length. */
const BEND = { max: 0.6, wind: 0.42 } as const;

/** Settles one wall with one tuft per founder. */
export function growTufts(
	microsites: WallMicrosites,
	founders: readonly PioneerFounder[]
): TuftSite[] {
	return founders.flatMap((founder) => {
		const { u, v, kind } = microsites.nearestCrack(founder.u, founder.v);
		if (!microsites.isClear(u, v, ROOT_RADIUS, ROOT_RADIUS)) return [];
		return growTuft(microsites, { ...founder, u, v }, kind === 'sill');
	});
}

function growTuft(
	microsites: WallMicrosites,
	founder: PioneerFounder,
	isBelowSill: boolean
): TuftSite[] {
	const { u, v, moisture, light, vigor, birth, seed } = founder;
	const random = rng(seed, 'tuft');
	const isFern = random() < (light < FERN_LIGHT ? 0.65 : 0.15);
	const form = isFern ? FERN : GRASS;
	const lean: Vec3 = [
		(random() - 0.5) * 1.1,
		// Tufts below a sill hang; the others rise toward the light.
		isBelowSill ? -0.25 - 0.3 * random() : 0.45 + 0.6 * random(),
		0.65 + 0.3 * random()
	];
	const length = form.length + 0.28 * vigor * random();
	const { wall } = microsites;
	const spring = springOf(wall, masonryToWorld(wall, u, v, 0), lean, length, form.spread, random);
	if (!keepsOpeningsFree(microsites, spring, u, v)) return [];
	const { spread, droop } = form;
	const phase = random();
	return [{ wall, u, v, moisture, light, vigor, birth, phase, isFern, spread, droop, spring }];
}

function springOf(
	wall: WallSurface,
	root: Vec3,
	lean: Vec3,
	length: number,
	spread: number,
	random: () => number
): TuftSpring {
	const normal = new Vector3(...wall.w);
	const direction = new Vector3(...wall.u)
		.multiplyScalar(lean[0])
		.addScaledVector(new Vector3(...wall.v), lean[1])
		.addScaledVector(normal, lean[2])
		.normalize();
	const axisA = normal.clone().cross(direction);
	// A tuft that stands straight out has no lean plane, so any wall axis serves.
	if (axisA.lengthSq() < 1e-8) axisA.set(...wall.u);
	const axisB = direction.clone().cross(axisA.normalize());
	const maxBend = BEND.max * length;
	const frequency = 2 * Math.PI * (1.1 + 0.22 / length + 0.5 * random());
	// Blades that bend fully also get shorter, which brings their tips closer to the wall.
	const reach = direction.dot(normal) * (length - maxBend ** 2 / (2 * length));
	const outward = axisB.dot(normal);
	const slack = Math.max(0, reach - spread * length * outward + WALL_TOLERANCE);
	return {
		...{ root, length, frequency, maxBend },
		direction: direction.toArray(),
		axisA: axisA.toArray(),
		axisB: axisB.toArray(),
		damping: 0.14 + 0.12 * random(),
		compliance: BEND.wind * length * frequency ** 2,
		minBendB: -Math.min(maxBend, slack / Math.max(1e-4, outward))
	};
}

/** Whether the resting blades hang in front of masonry only. */
function keepsOpeningsFree(
	microsites: WallMicrosites,
	{ direction, length }: TuftSpring,
	u: number,
	v: number
): boolean {
	const axis = new Vector3(...direction);
	const du = axis.dot(new Vector3(...microsites.wall.u)) * length;
	const dv = axis.dot(new Vector3(...microsites.wall.v)) * length;
	const steps = Math.ceil(length / OPENING_GAP);
	return Array.from({ length: steps }, (_, i) => (i + 1) / steps).every((t) =>
		microsites.isClear(u + du * t, v + dv * t, 0, 0)
	);
}
