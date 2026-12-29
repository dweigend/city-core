/** Parts of the service layer in front of the facade: ducts, collector, intakes and circulation. */

import { sectorOf } from '../core/loft-map.ts';
import { TubeBrush } from '../core/tube-brush.ts';
import type { Point } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { fromTier, toTier } from '../core/wall-frame.ts';
import { cowl } from '../kit/cowl-kit.ts';
import { bentDuct, bundleClamp, collar, wallBracket } from '../kit/duct-kit.ts';
import { escalatorTube } from '../kit/escalator-kit.ts';
import { pipe } from '../kit/pipe.ts';
import { glazedStairDrum, serviceDrums } from '../kit/shaft-kit.ts';
import { zigzagStair } from '../kit/stair-kit.ts';
import { ductPaint, PAINT, steelPaint } from '../tube-paints.ts';
import { TUBE_COLOR } from '../tube-surfaces.ts';
import type { DuctTube } from './duct-geometry.ts';
import type { TubePart } from './part-budget.ts';
import { rollOf } from './part-ranks.ts';
import { COLLECTOR } from './ring-collector.ts';
import { type DuctPlan, exhaustColor } from './service-network.ts';
import { shaftLevels } from './transit-boxes.ts';
import type { TransitPlan } from './transit-plan.ts';
import type { TierPlan } from './tube-plan.ts';
import { wallPart } from './wall-part.ts';

/** Radius of the single tube that stands in for a distant bundle, relative to one tube. */
const MERGED = 1.6;
/** Distance between the outer axes of the widest bundle in radii. */
const WIDEST_BUNDLE = 8;
/** Height of clamps above a floor in meters, and their distance from a bend in radii. */
const CLAMP_HEIGHT = 0.2;
const CLAMP_REACH = 2.4;

/** All parts that move air, water, power and people along the facade. */
export function serviceParts(plan: TierPlan): TubePart[] {
	const { services, intakes, transit } = plan;
	return [
		...services.ducts.map((duct) => {
			const { run, wall } = duct;
			const kind = run.isTrunk ? 'trunk' : 'branch';
			return wallPart(plan, kind, { key: run.key, wall }, (brush) => drawDuct(brush, plan, duct));
		}),
		...intakes.map((intake) =>
			wallPart(plan, 'intake', intake, (brush) =>
				cowl(brush.anchored(intake.base), { ...intake, yaw: 0, paint: PAINT.steel })
			)
		),
		...transit.map((item) =>
			wallPart(plan, 'transit', item, (brush) => drawTransit(brush, plan, item))
		),
		...collectorParts(plan)
	];
}

/** Ring collector and its feeders; one part, so that no piece outlives the others. */
function collectorParts(plan: TierPlan): TubePart[] {
	const { collector, feeders, tier, accents } = plan;
	if (!collector) return [];
	const { path, radius } = collector;
	const paint = ductPaint(exhaustColor(accents));
	return [
		wallPart(plan, 'trunk', { key: COLLECTOR, wall: tier.walls[0] }, (brush) => {
			const ring = path.map((point) => fromTier(brush.wall, point));
			pipe(brush, ring, { paint, radius, hasCaps: false });
			for (const feeder of feeders) {
				const own = new TubeBrush(brush.context, feeder.wall);
				pipe(own, feeder.path, { paint, radius: feeder.radius });
			}
		})
	];
}

function drawDuct(brush: TubeBrush, { tier, axes }: TierPlan, plan: DuctPlan): void {
	const { tubes, color, roll, end, section, z } = plan;
	const paint = ductPaint(color);
	const isHairpin = end?.kind === 'hairpin';
	const isFaceted = isHairpin || roll < axes.fold;
	const crest = isHairpin ? (z + Math.abs(end.tail[0][1])) / 2 : undefined;
	// Far away, a bundle merges into one thicker tube.
	const isMerged = brush.lod === 2 && section.count > 1;
	const shown = isMerged ? [tubes[Math.floor(section.count / 2)]] : tubes;
	for (const tube of shown) {
		const path = tube.path.map((point) => fromTier(brush.wall, point));
		const radii = isMerged ? tube.radii.map((radius) => radius * MERGED) : tube.radii;
		bentDuct(brush, { path, radii, paint, isFaceted, crest });
	}
	if (!brush.hasJoints) return;
	const levels = tier.storeys.slice(1).map(({ y0 }) => y0 + CLAMP_HEIGHT);
	ductJoints(brush, tubes, levels);
}

/** Clamps and brackets where an upright run passes a floor; the tubes of a bundle share them. */
function ductJoints(brush: TubeBrush, tubes: readonly DuctTube[], levels: readonly number[]): void {
	const [first, last] = [tubes[0], tubes[tubes.length - 1]];
	first.path.slice(1).forEach(([x, y1, z], i) => {
		const [px, y0, pz] = first.path[i];
		const opposite = last.path[i + 1];
		if (Math.hypot(x - px, z - pz) > 1e-6 || !opposite) return;
		const radius = first.radii[i + 1];
		const reach = radius * CLAMP_REACH + Math.abs(y1 - opposite[1]);
		const [low, high] = [Math.min(y0, y1) + reach, Math.max(y0, y1) - reach];
		for (const y of levels.filter((level) => level > low && level < high)) {
			const from = fromTier(brush.wall, [x, y, z]);
			const to = fromTier(brush.wall, [opposite[0], y, opposite[2]]);
			ductJoint(brush, from, to, radius);
		}
	});
}

/** Joint between the outer axes of a run; both are the same on a single tube. */
function ductJoint(brush: TubeBrush, from: Point, to: Point, radius: number): void {
	const { wall, context } = brush;
	// Tubes that turn around different facets of a curve share no clamp.
	const isSplit = Math.hypot(to[0] - from[0], to[2] - from[2]) > radius * WIDEST_BUNDLE;
	if (wall.loft && isSplit) return;
	const host = wall.loft ? sectorOf(context.walls ?? [], wall, from) : undefined;
	if (host && host.wall !== wall) {
		const end = fromTier(host.wall, toTier(wall, to));
		ductJoint(new TubeBrush(context, host.wall), host.at, end, radius);
		return;
	}
	// Tubes on another facet of a drum have no wall behind this brush.
	if ([from, to].some(([x]) => x < 0 || x > wall.width)) return;
	const isBundle = Math.abs(to[0] - from[0]) > 1e-6;
	if (isBundle) bundleClamp(brush, from, to, radius);
	else collar(brush, from, [0, 1, 0], radius);
	wallBracket(brush, [mix(from[0], to[0], 0.5), from[1], from[2]], radius);
}

function drawTransit(host: TubeBrush, { tier, axes }: TierPlan, plan: TransitPlan): void {
	// People need shafts of constant width on every profile.
	const brush = new TubeBrush(host.context, host.wall, true);
	if (plan.kind === 'stair') {
		zigzagStair(brush, { ...plan, paint: PAINT.steel });
		return;
	}
	if (plan.kind === 'escalator') {
		escalatorTube(brush, { ...plan, paint: PAINT.steel });
		return;
	}
	const { x, z, radius } = plan;
	const shaft = { x, z, radius, levels: shaftLevels(tier, plan.levels) };
	if (!plan.isService) {
		glazedStairDrum(brush, { ...shaft, paint: steelPaint(TUBE_COLOR.yellow) });
		return;
	}
	const isPainted = rollOf(tier, 'drum-paint', plan.key) < axes.transit - 0.55;
	serviceDrums(brush, {
		...shaft,
		paint: isPainted ? ductPaint(TUBE_COLOR.yellow) : PAINT.stainless
	});
}
