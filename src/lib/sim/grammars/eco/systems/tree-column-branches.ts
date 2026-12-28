/** Forked tree of straight poles: every pole keeps its place in the bundle from foot to tip. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { clamp } from '../core/eco-layout.ts';
import { buildMember } from '../core/eco-member.ts';
import { buildBundledPost } from '../core/eco-organs.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Tree column between two decks, in meters. */
export interface TreeSpec {
	readonly x: number;
	readonly z: number;
	readonly y0: number;
	readonly y1: number;
	/** Height share of the first fork. */
	readonly split: number;
	/** Horizontal distance from the shaft to the outermost tips. */
	readonly reach: number;
	/** Wall positions that no tip may leave. */
	readonly limits: readonly [min: number, max: number];
	/** Circumradius of one pole. */
	readonly pole: number;
	/** Triangles available for the tree. */
	readonly room: number;
	/** Prefers three fork levels to two. */
	readonly isDense: boolean;
}

/** Distance between neighboring poles of a bundle in pole radii; three-sided poles just touch. */
const PITCH = 1.8;
/** Triangles from which a tree has two or three fork levels, and a bundled shaft. */
const MIN_FORKED = 74;
const MIN_THRICE = 230;
const MIN_BUNDLED = 420;
/** Triangles for each fork level at LOD 1. */
const COARSE_LEVEL = 34;

/**
 * Builds the poles with their collar and the central shaft, which gets a shoe on large trees. At
 * LOD 1 only the branches remain, and one trunk per bay stands in for poles and shafts.
 */
export function buildTree(surface: OrganicSurface, spec: TreeSpec): void {
	const { x, z, y0, y1, pole, room } = spec;
	const levels = levelsOf(surface.lod, spec);
	const count = 2 ** levels;
	for (let i = 0; i < count; i++) {
		surface.paint(i % 2 === 0 ? 0.6 : 0.4, 0.1, 0.92);
		const path = polePath(spec, i, levels).slice(surface.lod === 0 ? 0 : 1);
		buildMember(surface, { path, radius: pole, sides: 3 });
	}
	if (surface.lod > 0) return;
	const path: Point[] = [
		[x, y0, z - pole * 1.6],
		[x, y1, z - pole * 1.6]
	];
	if (room > MIN_BUNDLED) {
		buildBundledPost(surface, { foot: path[0], head: path[1], radius: pole * 2, poles: 4 });
		return;
	}
	surface.paint(0.5, 0.1, 0.85);
	buildMember(surface, { path, radius: pole * 1.4, sides: 4 });
	if (room > MIN_FORKED) buildCollar(surface, spec, count);
}

function levelsOf(lod: number, { room, isDense }: TreeSpec): number {
	if (lod > 0) return clamp(Math.floor(room / COARSE_LEVEL), 1, 2);
	if (isDense && room > MIN_THRICE) return 3;
	return room > MIN_FORKED ? 2 : 1;
}

/** Foot, forks and tip of pole `i`; poles share a node as long as their tips share a branch. */
function polePath(spec: TreeSpec, i: number, levels: number): Point[] {
	const { x, z, y0, y1, split, reach, limits, pole } = spec;
	const last = 2 ** levels - 1;
	const tipOf = (tip: number) => clamp(x - reach + (2 * reach * tip) / last, ...limits);
	// Poles that lean to either side lie in two layers, so that crossing branches never meet.
	const depth = z + (i > last / 2 ? 0.9 : -0.5) * pole;
	const forks = Array.from({ length: levels + 1 }, (_, level): Point => {
		const size = 2 ** (levels - level);
		const first = Math.floor(i / size) * size;
		const spread = ((size - 1) / 2) * PITCH * pole;
		const center = level === 0 ? x : (tipOf(first) + tipOf(first + size - 1)) / 2;
		const node = clamp(center, limits[0] + spread, limits[1] - spread);
		const place = (i - first) * PITCH * pole - spread;
		const share = split + ((1 - split) * level) / levels;
		return [node + place, y0 + (y1 - y0) * share, depth];
	});
	return [[forks[0][0], y0, depth], ...forks];
}

/** Metal band that ties the poles below the first fork. */
function buildCollar(surface: OrganicSurface, spec: TreeSpec, count: number): void {
	const { x, z, y0, y1, split, pole } = spec;
	const y = y0 + (y1 - y0) * split;
	const half = ((count - 1) * PITCH + 2) * pole * 0.5 + 0.02;
	surface.paint(0.5, 0.15, 0.95);
	surface.wallBox(MaterialRole.metal, {
		x0: x - half,
		x1: x + half,
		y0: y - 0.24,
		y1: y - 0.08,
		z0: z - pole * 3,
		z1: z + pole * 1.9
	});
}
