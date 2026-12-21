/** Places belt trusses and perimeter exoskeletons into the free bands of one tier. */

import { claimRun, preferredLevels, type TierComponents } from './industrial-bands.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { ringTruss } from './industrial-ring-truss.ts';
import { emitRoofTruss } from './industrial-roof-truss.ts';
import { section } from './industrial-sections.ts';
import { bayCount, edgeWidth, groupedBays, type TierLattice } from './industrial-topology.ts';
import { TRUSS } from './industrial-warren-truss.ts';

const BELT_REACH = 1.15;
const BELT_RISE = 1.12;
/** Target panel of a belt truss, and the narrowest wall that shows more than a stub. */
const BELT_PANEL = 1.6;
const MIN_BELT_WALL = 2.4;
const EXO_REACH = 0.93;
/** Narrowest exoskeleton panel. Smaller bays merge evenly on tapered walls. */
const MIN_EXO_PANEL = 1.2;
const MIN_EXO_WALL = 0.8;

/** Emits the authored truss on the first of the ascending tiers with room; overhead modes top out. */
export function emitTruss(
	tiers: readonly TierComponents[],
	{ truss, bayWidth }: Pick<IndustrialParams, 'truss' | 'bayWidth'>,
	catwalk: number | undefined
): void {
	const top = tiers[tiers.length - 1];
	if (truss === 'off' || top.members.lod === 2) return;
	if (truss === 'belt') tiers.some((context) => emitBelt(context, bayWidth, catwalk));
	else if (truss === 'exoskeleton') tiers.some((context) => emitExoskeleton(context, bayWidth));
	else emitRoofTruss(top, truss, bayWidth);
}

/** One truss storey at the far end of the tier from a catwalk, centered on the bay axes. */
function emitBelt(context: TierComponents, bayWidth: number, catwalk?: number): boolean {
	const { tier } = context;
	const { bottomY, topY } = tier.volume;
	const opposite = catwalk !== undefined && catwalk > (bottomY + topY) / 2 ? 0 : 1;
	const band = (y: number) => ({
		bottom: y - 0.08,
		top: y + BELT_RISE + 0.2,
		near: 0,
		far: BELT_REACH + 0.23
	});
	const levels = preferredLevels(tier, opposite);
	const run = claimRun(context, levels, band, MIN_BELT_WALL) ?? claimRun(context, levels, band);
	if (!run) return false;
	ringTruss(context, {
		storeys: [run.edges],
		levels: [run.y + TRUSS.chord / 2, run.y + BELT_RISE],
		reach: BELT_REACH,
		panels: (edge, width) => {
			const bays = groupedBays(bayAxes(tier, edge, bayWidth), width, BELT_PANEL);
			return bays * Math.max(1, Math.round(width / bays / BELT_PANEL));
		},
		ties: 'lowest'
	});
	return true;
}

/** Claims every storey on its own, so a catwalk or canopy only opens the frame where it stands. */
function emitExoskeleton(context: TierComponents, bayWidth: number): boolean {
	const { tier, occupancy } = context;
	const { tierIndex, bottomY, topY } = tier.volume;
	const wide = (y: number, edge: number) => section(tier, edge, y).width >= MIN_EXO_WALL;
	const storeys = tier.storeys.slice(1).map((top, i) => {
		const bottom = tier.storeys[i];
		const band = { bottom, top, near: 0, far: EXO_REACH + 0.19 };
		const edges = tier.edgeRoles.flatMap((_, edge) =>
			wide(bottom, edge) && wide(top, edge) && occupancy.claimBands(tierIndex, edge, [band])
				? [edge]
				: []
		);
		return new Set(edges);
	});
	if (!storeys.some(({ size }) => size > 0)) return false;
	const half = TRUSS.chord / 2;
	ringTruss(context, {
		storeys,
		levels: tier.storeys.map((y) => Math.min(topY - half, Math.max(bottomY + half, y))),
		reach: EXO_REACH,
		panels: (edge, width) => groupedBays(bayAxes(tier, edge, bayWidth), width, MIN_EXO_PANEL),
		ties: 'all'
	});
	return true;
}

function bayAxes(tier: TierLattice, edge: number, bayWidth: number): number {
	return bayCount(edgeWidth(tier.reference, edge), bayWidth);
}
