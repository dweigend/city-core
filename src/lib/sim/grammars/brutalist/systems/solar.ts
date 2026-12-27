/** Shades every wall for its own summer noon and steps it back toward the winter noon. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { WallFrame } from '../core/brutalist-frame.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import { type StepWall, stepLattice } from '../core/step-lattice.ts';
import { solveSteps } from '../core/step-map.ts';
import { buildStepShell } from '../core/step-shell.ts';

/** Depth of one terrace as a share of the authored depth. */
const TERRACE = 0.5;
/** Clear window height as a share of a storey, which the hood has to shade. */
const CLEAR = 0.64;
/** Smallest reveal in meters and largest hood as a share of the free depth and of the bay. */
const MIN_REVEAL = 0.25;
const FREE_SHARE = 0.14;
const BAY_SHARE = 0.4;
/** Width in meters that one slot between two fins aims at. */
const SLOT = 1.1;
/** Concrete left beside a leaning reveal in meters. */
const WEB = 0.08;
/** Width of a window without shade as a share of a shaded one. */
const UNSHADED = 0.6;

const DEGREES = Math.PI / 180;
const YEAR_DAYS = 365;
/** Days of the June and the December solstice, counted from 1 on January 1. */
const JUNE = 172;
const DECEMBER = 355;
/** Walls whose normal meets the sun at a smaller cosine need no shade. */
const GRAZING = 0.04;
/** Largest offset of a fin along the wall per meter of its depth. */
const MAX_LEAN = 0.6;

/** Noon sun of both solstices in world space: +X east, +Y up, +Z south. */
interface SolarSite {
	readonly summer: Vector3;
	readonly winter: Vector3;
	/** Rotation of the lot about the vertical axis in radians, as in `rotateY`. */
	readonly turn: number;
}

/** Shading proportions of one wall, all per meter. */
interface WallSun {
	/** Hood depth per meter of window height, zero on a wall that needs no shade. */
	readonly hood: number;
	/** Offset of the fins along the wall per meter of depth, against the rays. */
	readonly lean: number;
	/** Setback per meter of height of a terrace plane that faces the winter sun squarely. */
	readonly terrace: number;
}

/**
 * Builds brise-soleil bays with hoods of `height · (sun · normal) / sun.y` meters. Every bay of a
 * drum is a wall of its own here and answers the sun with its own normal. A positive
 * `gradient` steps the walls that face the winter sun back, a negative one the walls that turn away.
 */
export function buildSolar(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const { depth, gradient, latitude, azimuth } = design;
	const site = solarSite(latitude, azimuth);
	const unit = depth * TERRACE;
	const lattice = stepLattice(tier, design, { unit }, drum);
	const { levels, walls } = lattice;
	const suns = new Map(walls.map((wall) => [wall, wallSun(wall.frame, site)]));
	const map = solveSteps(
		lattice,
		({ wall, row }) => {
			const run = (suns.get(wall)?.terrace ?? 0) * gradient;
			return (Math.max(0, run) * (levels[row] - levels[0])) / unit;
		},
		design.covered
	);
	const share = 1.3 - design.solid;
	const shade = (wall: StepWall) => suns.get(wall)?.hood ?? 0;
	return buildStepShell(tier, design, lod, {
		map,
		seat: (wall) => {
			const hood = shade(wall) * CLEAR * tier.floorHeight;
			return shadedSeat(wall, Math.min(depth, hood), suns.get(wall)?.lean ?? 0, share);
		},
		opening: ({ wall }) => (shade(wall) ? share : share * UNSHADED)
	});
}

/** Sinks the glass below its hood and divides the window by fins where the wall needs shade. */
function shadedSeat({ frame, pitch }: StepWall, hood: number, lean: number, share: number) {
	const room = Math.min(frame.clearance * FREE_SHARE, pitch * BAY_SHARE);
	const depth = Math.min(room, Math.max(MIN_REVEAL, hood));
	if (!hood) return { depth };
	const pier = Math.max(0, (pitch * (1 - share)) / 2 - WEB);
	const slope = Math.min(Math.abs(lean), pier / depth) * Math.sign(lean);
	return { depth, lean: slope, slots: Math.max(1, Math.round((pitch * share) / SLOT)) };
}

/** Finds both solstice suns of a site; the longer day is always the summer one. */
function solarSite(latitude: number, azimuth: number): SolarSite {
	const days = latitude < 0 ? [DECEMBER, JUNE] : [JUNE, DECEMBER];
	const [summer, winter] = days.map((day) => sunDirection(latitude * DEGREES, day, 12));
	return { summer, winter, turn: azimuth * DEGREES };
}

/** Evaluates a wall by dot products with the fixed world suns alone. */
function wallSun({ normal, along }: WallFrame, { summer, winter, turn }: SolarSite) {
	const outward = turned(normal, turn);
	const high = summer.dot(outward);
	const low = winter.dot(outward);
	const shaded = high > GRAZING;
	const lateral = shaded ? summer.dot(turned(along, turn)) / high : 0;
	const terrace = Math.abs(low) > GRAZING ? (winter.y * low) / (1 - winter.y ** 2) : 0;
	return {
		hood: shaded ? high / summer.y : 0,
		lean: Math.max(-MAX_LEAN, Math.min(MAX_LEAN, lateral)),
		terrace
	} satisfies WallSun;
}

/**
 * Unit vector toward the sun.
 *
 * Adapted from `city-reference/geometry-sun-direction.ts` after Spencer 1971, "Fourier series
 * representation of the position of the sun", Search 2(5), 172.
 *
 * @param latitude - Radians, positive to the north.
 * @param day - Day of the year, 1 on January 1.
 * @param hour - Apparent solar time; 12 is noon.
 */
function sunDirection(latitude: number, day: number, hour: number): Vector3 {
	const tilt = declination((2 * Math.PI * (day - 1)) / YEAR_DAYS);
	const hourAngle = (Math.PI / 12) * (hour - 12);
	const meridian = Math.cos(tilt) * Math.cos(hourAngle);
	const axial = Math.sin(tilt);
	return new Vector3(
		-Math.cos(tilt) * Math.sin(hourAngle),
		Math.sin(latitude) * axial + Math.cos(latitude) * meridian,
		Math.sin(latitude) * meridian - Math.cos(latitude) * axial
	);
}

/** Solar declination in radians, within 0.0006 of the ephemeris. */
function declination(phase: number): number {
	return (
		0.006918 -
		0.399912 * Math.cos(phase) +
		0.070257 * Math.sin(phase) -
		0.006758 * Math.cos(2 * phase) +
		0.000907 * Math.sin(2 * phase) -
		0.002697 * Math.cos(3 * phase) +
		0.00148 * Math.sin(3 * phase)
	);
}

/** Direction of the lot in world space, by the same convention as `Matrix4.makeRotationY`. */
function turned({ x, z }: Vector3, angle: number): Vector3 {
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	return new Vector3(x * cos + z * sin, 0, z * cos - x * sin);
}
