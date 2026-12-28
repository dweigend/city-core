/** G18. Staggered clay stems flare into ribbed circular balconies and planted bowls. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildBioBubbles, wallRegion } from '../core/eco-bio-bubbles.ts';
import { type Point, ring, trace } from '../core/eco-curve.ts';
import { gradedAt } from '../core/eco-frame.ts';
import { type BaySpan, divideBays, groupStoreys, type StoreyGroup } from '../core/eco-layout.ts';
import type { Skin } from './envelope-builders.ts';

interface Bowl {
	readonly x: number;
	readonly z: number;
	readonly foot: number;
	readonly lip: number;
	readonly radius: number;
	readonly power: number;
}

/** Alternates the supported bays so the next row opens onto the terrace below. */
export function buildChaliceTerrace(skin: Skin): void {
	const { context, wall, tier, params } = skin;
	const { depth, order } = params;
	const bays = divideBays(wall, Math.max(5.5, params.bay));
	for (const group of groupStoreys(tier.facadeStoreys, order)) {
		buildGallery(skin, group.y0);
		if (group.height < 0.8) continue;
		const stagger = bays.length > 1 || wall.facets > 1;
		const occupied = bays.filter((bay) => !stagger || (bay.index + group.index) % 2 === 0);
		for (const bay of occupied) buildBowl(skin, sizeBowl(skin, group, bay));
	}
	if (skin.pattern !== 'voronoi') return;
	buildBioBubbles(context, tier, wall, {
		...wallRegion(tier, wall),
		y: [tier.facadeY0, tier.height],
		z: depth * 0.65,
		coverage: 1
	});
}

function buildGallery({ opaque, back, wall, params }: Skin, y: number): void {
	opaque.paint(0.45, 0.5, 0.88);
	opaque.wallBox(MaterialRole.wall, {
		x0: 0,
		x1: wall.width,
		y0: y,
		y1: y + 0.19,
		z0: back,
		z1: params.depth * 0.72
	});
}

function sizeBowl(skin: Skin, group: StoreyGroup, bay: BaySpan): Bowl {
	const { depth, activity, solid } = skin.params;
	const flare = gradedAt(skin, activity, [bay.x, group.y1]);
	const levels = group.storeys.length;
	const reach = Math.min(0.46, 0.28 + 0.09 * flare + levels * 0.045);
	return {
		x: bay.x,
		z: depth * (0.32 + flare * 0.3),
		foot: group.y0 + 0.12,
		lip: group.y1 - 0.06,
		radius: bay.width * reach,
		power: 1.15 + (2.6 - 1.6 * solid) / levels + 1.2 * (1 - flare)
	};
}

function buildBowl({ opaque, params }: Skin, bowl: Bowl): void {
	const { x, z, foot, lip, radius, power } = bowl;
	const fine = opaque.lod === 0;
	const circle = (y: number, size: number) =>
		ring(fine ? 12 : 8, (cos, sin): Point => [x + size * cos, y, z - size * sin]);
	const stem = radius * (0.08 + 0.18 * params.solid);
	const height = lip - foot - 0.25;
	const profile = (fraction: number, offset = 0) =>
		circle(foot + fraction * height, stem + (radius - stem) * fraction ** power + offset);
	const courses = params.bay < 5 ? 3 : 3 + Math.min(params.order, 3);
	const steps = fine ? courses : 2;
	const shell = [circle(foot, 0), profile(0)];
	for (let i = 1; i <= steps; i++) {
		// Each printed course ends with a small outward bead and a sharp return.
		if (fine) shell.push(profile(i / steps - 0.045 / height, 0.065));
		shell.push(profile(i / steps));
	}
	shell.push(circle(lip, radius));
	if (fine) shell.push(circle(lip, radius * 0.9), circle(lip - 0.14, radius * 0.86));
	const floor = fine ? lip - 0.14 : lip;
	opaque.paint(0.42, 0.5, 0.95);
	const rim = shell[shell.length - 1];
	if (params.greenery === 0) shell.push(circle(floor, 0));
	opaque.loft(MaterialRole.wall, shell, true);
	if (params.greenery === 0) return;
	const mound = trace(fine ? 2 : 1, (fraction) =>
		circle(
			floor + (0.12 + 0.38 * params.greenery) * fraction,
			radius * 0.87 * (1 - fraction * fraction)
		)
	);
	opaque.paint(0.58, 0.72, 0.94);
	opaque.loft(MaterialRole.accent, [rim, ...mound.slice(1)], true);
}
