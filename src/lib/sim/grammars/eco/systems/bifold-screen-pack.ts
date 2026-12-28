/** Package of folding leaves that hangs on its guide track and parks at one post. */

import type { OrganicSurface } from '../core/eco-surface.ts';
import { buildFoldedPair, buildLeaf, type Hinge, type LeafPattern } from './bifold-screen-leaf.ts';

/** Leaves on one side of a bay, in meters. */
export interface LeafPack {
	readonly pattern: LeafPattern;
	/** Opaque share of a leaf. */
	readonly solid: number;
	/** Tint of the bay, `[0, 1]`. */
	readonly drift: number;
	/** Depth of the guide track. */
	readonly track: number;
	readonly pairs: number;
	/** Length of an unfolded pair. */
	readonly width: number;
	/** Fold angle of the leaf next to the post in radians. */
	readonly angle: number;
	readonly fields: number;
	/** Leaves the inner leaf of every pair plain. */
	readonly isLean: boolean;
	readonly y0: number;
	readonly y1: number;
}

/** Share of the leaf next to the post in the length of its pair; at most one half. */
const KNEE: Readonly<Record<LeafPattern, number>> = { slats: 0.5, rhombi: 0.46, coffers: 0.38 };

/** Pairs of leaves from the post at `start` toward `side`; every pair returns to the track. */
export function buildPack(
	surface: OrganicSurface,
	pack: LeafPack,
	start: number,
	side: 1 | -1
): void {
	const { pattern, track, solid, drift, pairs, width, angle, fields, isLean, y0, y1 } = pack;
	const [near, far] = [KNEE[pattern] * width, (1 - KNEE[pattern]) * width];
	const fold = near * Math.sin(angle);
	const knee = near * Math.cos(angle);
	const span = knee + Math.sqrt(far * far - fold * fold);
	for (let i = 0; i < pairs; i++) {
		const x = start + side * span * i;
		const path: [Hinge, Hinge, Hinge] = [
			[x, track],
			[x + side * knee, track + fold],
			[x + side * span, track]
		];
		if (side < 0) path.reverse();
		surface.paint((drift + 0.37 * (side + 1 + i)) % 1, 0.15, 0.92);
		if (surface.lod > 0) {
			buildFoldedPair(surface, path, [y0, y1]);
			continue;
		}
		const leaf = { y0, y1, solid };
		buildLeaf(surface, { ...leaf, pattern, fields, from: path[0], to: path[1] });
		// Where triangles are scarce, every second leaf is a plain board.
		const inner = isLean ? ({ pattern: 'slats', fields: 1 } as const) : { pattern, fields };
		buildLeaf(surface, { ...leaf, ...inner, from: path[1], to: path[2] });
	}
}
