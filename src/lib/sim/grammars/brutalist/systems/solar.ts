/** Shades every wall for its own summer noon and steps it back toward the winter noon. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { foldBounds } from '../core/brutalist-frame.ts';
import { wallFrames } from '../core/brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { type StepWall, stepLattice } from '../core/step-lattice.ts';
import { solveSteps } from '../core/step-map.ts';
import { buildStepShell } from '../core/step-shell.ts';
import { solarSite, wallSun } from './solar-rays.ts';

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

/**
 * Builds brise-soleil bays with hoods of `height · (sun · normal) / sun.y` meters. A positive
 * `gradient` steps the walls that face the winter sun back, a negative one the walls that turn away.
 */
export function buildSolar(tier: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	const { bay, depth, gradient, latitude, azimuth } = design;
	const site = solarSite(latitude, azimuth);
	const unit = depth * TERRACE;
	const lattice = stepLattice(wallFrames(tier), foldBounds(tier, design), { bay, unit });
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
