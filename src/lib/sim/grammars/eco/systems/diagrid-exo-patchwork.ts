/** G15. An open post-and-beam structure with independently seeded plug-in bays. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildBioBubbles } from '../core/eco-bio-bubbles.ts';
import { gradedAt } from '../core/eco-frame.ts';
import {
	type BaySpan,
	bayBorders,
	divideBays,
	rollOf,
	type StoreyBand
} from '../core/eco-layout.ts';
import { buildBlocks, buildMesh, buildPergola, buildStairs } from './diagrid-exo-modules.ts';
import { buildNest } from './diagrid-exo-nest.ts';
import type { Skin } from './envelope-builders.ts';

/** One clear opening inside the posts and beams, in meters. */
export interface Slot {
	/** Stable bay and storey key. */
	readonly key: string;
	/** Horizontal center in wall meters. */
	readonly x: number;
	/** Center above the tier base in meters. */
	readonly y: number;
	/** Clear span between posts in meters. */
	readonly width: number;
	/** Clear height between beams in meters. */
	readonly height: number;
	/** Front plane in meters from the wall. */
	readonly z: number;
	/** Local actuation after applying the field. */
	readonly active: number;
}

// A plug-in needs a clear span for a stair flight, even behind a narrower thermal grid.
const MIN_SPAN = 4.8;
const KIT = [buildMesh, buildMesh, buildNest, buildColony, buildStairs, buildBlocks, buildPergola];

/** Builds the shared skeleton before fitting one module into each available opening. */
export function buildPatchwork(skin: Skin): void {
	const { tier, wall, params } = skin;
	const bays = divideBays(wall, Math.max(MIN_SPAN, params.bay));
	const half = 0.065 + 0.13 * params.solid;
	buildFrame({ ...skin, bays }, half);
	const coverage = colonyCoverage(skin, half);
	for (const row of tier.facadeStoreys) {
		if (row.height < 1) continue;
		for (const bay of bays) {
			const key = slotKey(bay, row);
			const active = gradedAt(skin, params.activity, [bay.x, row.y0]);
			const slot = {
				key,
				active,
				x: bay.x,
				y: row.y0 + row.height / 2,
				width: bay.width - 2 * half,
				height: row.height - 2 * half,
				z: params.depth
			};
			moduleFor(skin, key)(skin, slot, coverage);
		}
	}
}

function buildFrame({ tier, wall, opaque, bays, back, params }: Skin, half: number): void {
	const z = params.depth;
	opaque.paint(0.52, 0.12, 0.94);
	const levels = [...tier.facadeStoreys.map(({ y0 }) => y0), tier.height];
	for (const y of levels) {
		const span = { x0: 0, x1: wall.width, y0: y - half, y1: y + half };
		opaque.wallBox(MaterialRole.trim, { ...span, z0: back, z1: z });
	}
	opaque.paint(0.75, 0.15, 0.98);
	for (const x of bayBorders(bays)) {
		opaque.wallBox(MaterialRole.metal, {
			x0: x - half,
			x1: x + half,
			y0: tier.facadeY0 - half,
			y1: tier.height + half,
			z0: z - 0.2,
			z1: z + 0.12
		});
	}
}

function slotKey(bay: BaySpan, row: StoreyBand): string {
	return `patch/${bay.key}/${row.index}`;
}

function moduleFor({ tier }: Skin, key: string) {
	return KIT[Math.floor(rollOf(tier, 'module', key) * KIT.length)];
}

/** Only owned bays contribute area. A shared bay still draws on each facet that cuts it. */
function colonyCoverage(skin: Skin, half: number): number {
	const { tier, params } = skin;
	const bays = tier.dressed
		.flatMap((wall) => divideBays(wall, Math.max(MIN_SPAN, params.bay)))
		.filter((bay) => bay.isOwned);
	let area = 0;
	for (const row of tier.facadeStoreys) {
		if (row.height < 1) continue;
		const colonies = bays.filter((bay) => moduleFor(skin, slotKey(bay, row)) === buildColony);
		for (const bay of colonies) {
			area += (bay.width - 2 * half) * (row.height - 2 * half);
		}
	}
	return area / (tier.perimeter * (tier.height - tier.facadeY0));
}

function buildColony(skin: Skin, slot: Slot, coverage: number): void {
	const { key, x, y, z, width, height } = slot;
	skin.opaque.paint(0.25, 0.86, 0.87);
	skin.opaque.wallBox(MaterialRole.metal, {
		x0: x - width / 2,
		x1: x + width / 2,
		y0: y - height / 2,
		y1: y + height / 2,
		z0: z - 0.29,
		z1: z - 0.24
	});
	buildBioBubbles(skin.context, skin.tier, skin.wall, {
		key,
		x: [x - width / 2, x + width / 2],
		y: [y - height / 2, y + height / 2],
		z: z - 0.24,
		radius: [0.35, 0.9],
		coverage
	});
}
