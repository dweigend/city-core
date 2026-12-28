/**
 * Brick wave (G19): sculpted, corbelled masonry balconies whose crest swings between parapet and
 * full height, set against planter shelves or braced bamboo frames with mesh balconies.
 */

import { alignedFrames, buildBackdrop, recessOf } from '../core/eco-frame.ts';
import type { EcoContext, EcoTier } from '../core/eco-layout.ts';
import { resolveTopology } from '../eco-params.ts';
import type { WaveFrame } from './brick-wave-contour.ts';
import { planDetail } from './brick-wave-detail.ts';
import { buildDistantWave } from './brick-wave-distant.ts';
import { buildBracedFrames } from './brick-wave-frames.ts';
import { buildMasonry } from './brick-wave-masonry.ts';
import { buildShelves } from './brick-wave-shelves.ts';
import { planZones, type ZoneKind, type ZoneRun } from './brick-wave-zones.ts';

const ZONES: Readonly<Record<ZoneKind, (frame: WaveFrame, run: ZoneRun) => void>> = {
	brick: buildMasonry,
	waffle: buildShelves,
	cross: buildBracedFrames
};

/** Builds the contrasting zones of every dressed wall in front of a recessed thermal wall. */
export function buildBrickWave(context: EcoContext, tier: EcoTier): void {
	const { depth, solid } = context.params;
	const topology = resolveTopology(context.params);
	for (const wall of alignedFrames(context, tier)) {
		const inset = recessOf(wall, 0.55 + 0.3 * depth);
		const reach = Math.min(0.28 + 0.48 * depth, tier.outReach * 0.8);
		const frame: WaveFrame = { ...wall, inset, reach, detail: planDetail(wall) };
		if (context.lod === 2) {
			buildDistantWave(frame, topology);
			continue;
		}
		buildBackdrop(frame, inset, { solid: Math.min(solid, 0.5), sill: 0.35 }, true);
		const runs = tier.facadeStoreys.flatMap((storey) => planZones(frame, topology, storey));
		for (const run of runs) ZONES[run.kind](frame, run);
	}
}
