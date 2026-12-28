/** G11. A perforated steel net stretched across concrete balconies carries the algae colony. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildBioBubbles, wallRegion, windowVoids } from '../core/eco-bio-bubbles.ts';
import { gradedAt } from '../core/eco-frame.ts';
import { bayBorders, divideBays } from '../core/eco-layout.ts';
import type { Skin } from './envelope-builders.ts';

/** Keeps the glazed centers clear across the whole colony, including the far side of a drum. */
export function buildColonyGrid(skin: Skin): void {
	const { context, tier, wall, params, opaque, back } = skin;
	const { height, facadeY0, facadeStoreys } = tier;
	const z = params.depth * 0.45;
	const span = { x0: 0, x1: wall.width };
	buildNet(skin, z);
	opaque.paint(0.5, 0.1, 0.95);
	for (const { y0 } of facadeStoreys) {
		opaque.wallBox(MaterialRole.trim, { ...span, y0, y1: y0 + 0.18, z0: back, z1: z + 0.08 });
	}
	const half = 0.04 + 0.085 * params.solid;
	for (const x of bayBorders(skin.bays)) {
		opaque.wallBox(MaterialRole.metal, {
			x0: x - half,
			x1: x + half,
			y0: facadeY0,
			y1: height,
			z0: z - half,
			z1: z + half
		});
	}
	if (context.lod === 0 && params.greenery > 0) buildBeds(skin, z);
	const bays = wall.facets === 1 ? skin.bays : ringBays(skin);
	buildBioBubbles(context, tier, wall, {
		...wallRegion(tier, wall),
		y: [facadeY0, height],
		z,
		voids: windowVoids(bays, facadeStoreys, 0.42)
	});
}

/** Strips span the slab edges and piers, leaving real openings through the perforated net. */
function buildNet({ opaque, tier, bays, wall, params }: Skin, z: number): void {
	const { height, facadeY0, facadeStoreys } = tier;
	opaque.paint(0.25, 0.86, 0.82);
	const panel = (x0: number, x1: number, y0: number, y1: number, face = z) =>
		opaque.wallBox(MaterialRole.metal, { x0, x1, y0, y1, z0: face - 0.03, z1: face });
	for (const x of bayBorders(bays)) {
		const half = bays[0].width * (0.1 + 0.16 * params.solid);
		panel(x - half, x + half, facadeY0, height, z - 0.02);
	}
	for (const { y0, y1, height } of facadeStoreys) {
		panel(0, wall.width, y0, y0 + height * 0.26);
		panel(0, wall.width, y1 - height * 0.16, y1);
	}
}

function ringBays({ tier, wall, params }: Skin) {
	return tier.walls.flatMap((facet) =>
		divideBays(facet, params.bay)
			.filter((bay) => bay.isOwned)
			.map((bay) => ({
				...bay,
				x: bay.x + facet.arc - wall.arc
			}))
	);
}

function buildBeds(skin: Skin, z: number): void {
	const { opaque, tier, bays, params } = skin;
	for (const row of tier.facadeStoreys) {
		for (const bay of bays) {
			const half = bay.width * (0.12 + 0.22 * gradedAt(skin, params.activity, [bay.x, row.y0]));
			const span = { x0: bay.x - half, x1: bay.x + half, z0: z - 0.32, z1: z + 0.015 };
			const y = row.y0 + 0.42;
			opaque.paint(0.4, 0.1, 0.85);
			opaque.wallBox(MaterialRole.trim, { ...span, y0: row.y0 + 0.16, y1: y });
			opaque.paint(0.55, 0.72, 0.95);
			opaque.wallBox(MaterialRole.accent, { ...span, y0: y, y1: y + 0.34 * params.greenery });
		}
	}
}
