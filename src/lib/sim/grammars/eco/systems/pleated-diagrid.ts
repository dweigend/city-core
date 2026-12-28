/** G16. Alternating slab depths fold a triangular truss around the thermal envelope. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type BaySpan, bayBorders, clamp, divideBays, groupStoreys } from '../core/eco-layout.ts';
import type { Skin } from './envelope-builders.ts';
import { buildInverted, buildLoggia, type Pleat } from './pleated-diagrid-infill.ts';

/** Fits the equilateral pitch in the inclined plane to a whole number of bays. */
export function buildPleatedDiagrid(skin: Skin): void {
	const { tier, params, wall } = skin;
	const rows = groupStoreys(tier.facadeStoreys, params.order);
	const rise = (tier.height - tier.facadeY0) / rows.length;
	const pitch = (2 * Math.hypot(rise, params.depth)) / Math.sqrt(3);
	const bays = divideBays(wall, Math.max(3.9, pitch * 0.72 + params.bay * 0.28));
	const z = (j: number) => 0.24 + (j % 2) * params.depth;
	for (const row of rows) {
		const fold = { ...row, z0: z(row.index), z1: z(row.index + 1), width: bays[0].width };
		buildSlab(skin, row.y0, fold.z0);
		if (row.height < 0.6) continue;
		buildRow(skin, fold, bays);
	}
	buildSlab(skin, tier.height, z(rows.length));
}

function buildSlab({ opaque, back, wall, pattern }: Skin, y: number, z: number): void {
	const role = pattern === 'triangle' ? MaterialRole.trim : MaterialRole.timber;
	opaque.paint(0.54, 0.12, 0.94);
	opaque.wallBox(role, {
		x0: 0,
		x1: wall.width,
		y0: y - 0.09,
		y1: y + 0.09,
		z0: back,
		z1: z + 0.08
	});
}

function buildRow(skin: Skin, fold: Pleat, bays: readonly BaySpan[]): void {
	if (skin.wall.facets === 1) buildCorners(skin, fold);
	const outward = fold.z1 > fold.z0;
	const middle = outward ? buildInverted : buildLoggia;
	const between = outward ? buildLoggia : buildInverted;
	for (const bay of bays) {
		buildPair(skin, fold, bay);
		middle(skin, fold, bay.x);
	}
	for (const x of bayBorders(bays)) {
		// At a mitre both walls supply half a panel. Around a drum this includes shared bays.
		between(skin, fold, x);
	}
}

function buildCorners({ opaque, wall, pattern }: Skin, row: Pleat): void {
	const role = pattern === 'triangle' ? MaterialRole.trim : MaterialRole.timber;
	const depth = (fraction: number) => row.z0 + (row.z1 - row.z0) * fraction;
	for (const x of [0, wall.width]) {
		opaque.rib(
			role,
			[
				[x, row.y0],
				[x, row.y1]
			],
			{
				half: 0.15,
				back: (fraction) => depth(fraction) - 0.16,
				front: (fraction) => depth(fraction) + 0.12
			}
		);
	}
}

function buildPair(skin: Skin, row: Pleat, bay: BaySpan): void {
	const { opaque, params, pattern, tier } = skin;
	const role = pattern === 'triangle' ? MaterialRole.trim : MaterialRole.timber;
	const half = 0.055 + params.solid * 0.105;
	const outward = row.z1 > row.z0;
	const tip = row.y1 === tier.height && !tier.isCovered ? 0.17 : 0;
	const z = (fraction: number) => row.z0 + (row.z1 - row.z0) * fraction;
	// Each chord has its own end caps, even where the next wall has a different pitch.
	const drum = skin.wall.facets > 1;
	const left = (drum ? bay.x0 : 0) + half;
	const right = (drum ? bay.x1 : skin.wall.width) - half;
	const joint = (x: number) => clamp(x, left, right);
	opaque.paint(0.54, 0.12, 0.96);
	for (const edge of [bay.x0, bay.x1]) {
		const [start, end] = outward ? [bay.x, edge] : [edge, bay.x];
		const top = end + (end - start) * tip;
		const path = [
			[joint(start), row.y0],
			[joint(top), row.y1 + tip * row.height]
		] as const;
		opaque.rib(role, path, {
			half,
			back: (fraction) => z(fraction * (1 + tip)) - 0.16,
			front: (fraction) => z(fraction * (1 + tip)) + 0.12
		});
	}
}
