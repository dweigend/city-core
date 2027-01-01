/** Derives free ground with its trees from an authored area, with or without Terrain and buildings. */

import { hashSeed, rng } from '../../seeded-random.ts';
import type { TerrainSurface } from '../../terrain/terrain-surface.ts';
import { type GroundRelief, isOpenGround, pointAbove } from '../contracts/ground-relief.ts';
import { createSurfaceField, meanField } from '../contracts/surface-field.ts';
import type { FloraSurfaces, GroundSurface, Occluder, TreeSlot } from '../contracts/surfaces.ts';
import { buildingNames, buildingOccluders } from './building-occluders.ts';
import type { PlacedBuilding } from './placed-buildings.ts';
import { footprintOn } from './roof-decks.ts';
import { isFree } from './tree-slots.ts';

/** Authored planting area in world XZ meters. */
export interface GroundArea {
	readonly groundX: number;
	readonly groundZ: number;
	readonly groundWidth: number;
	readonly groundDepth: number;
}

const GROUND_KEY = 'ground';
/** Sample pitch in meters of elevation and water. */
const RELIEF_CELL = 0.25;
/** Unplanted border in meters. */
const MARGIN = 0.3;
/** Meadow soil holds most of the rain. */
const RUNOFF_COEFF = 0.2;
/**
 * Side in meters of the patches that carry one tree each, the shortest ground side that still takes
 * a row of trees, and the random share of a tree's place.
 */
const TREE_PATCH = { side: 10, minSide: 4, jitter: 0.8 } as const;
const TREE_SCALE = { from: 0.75, span: 0.35 } as const;
const PIT_RADIUS = 0.95;

/** True when the area has an extent, so the node grows on its own ground. */
export function hasGround({ groundWidth, groundDepth }: GroundArea): boolean {
	return groundWidth > 0 && groundDepth > 0;
}

/**
 * Creates a sampler of the ground below an area. It returns its previous relief while elevation and
 * water stay the same, so a Terrain change elsewhere keeps the ground planting.
 */
export function reliefReader(): (area: GroundArea, terrain?: TerrainSurface) => GroundRelief {
	let latest: GroundRelief | undefined;
	return (area, terrain) => {
		const relief = readRelief(area, terrain);
		if (!latest || !isSameRelief(latest, relief)) latest = relief;
		return latest;
	};
}

/** Collects the ground of one node on its sampled relief. */
export function collectGround(
	area: GroundArea,
	relief: GroundRelief,
	buildings: readonly PlacedBuilding[],
	seed: number
): FloraSurfaces {
	const occluders = buildingOccluders(buildings, buildingNames(buildings));
	const ground = groundSurface(area, relief, occluders);
	return Object.freeze({
		...{ walls: [], ledges: [], decks: [], links: [], dripLines: [], cisterns: [], slots: [] },
		grounds: [ground],
		treeSlots: groundTrees(ground, occluders, seed),
		occluders,
		skippedPartyWalls: 0
	});
}

function groundSurface(
	area: GroundArea,
	relief: GroundRelief,
	occluders: readonly Occluder[]
): GroundSurface {
	const { groundX, groundZ, groundWidth: width, groundDepth: depth } = area;
	const [x, z] = [groundX - width / 2, groundZ + depth / 2];
	const frame = {
		origin: [x, meanField(relief.elevation), z],
		u: [1, 0, 0],
		v: [0, 0, -1],
		w: [0, 1, 0]
	} as const;
	return {
		...{ key: GROUND_KEY, ...frame, width, depth, relief },
		margin: MARGIN,
		obstacles: occluders.flatMap((tier) => footprintOn(frame, [width, depth], tier)),
		runoffCoeff: RUNOFF_COEFF
	};
}

/** Samples the Terrain from the corner at the lowest x and the highest z. Without it, Y = 0. */
function readRelief(area: GroundArea, terrain?: TerrainSurface): GroundRelief {
	const { groundX, groundZ, groundWidth: width, groundDepth: depth } = area;
	const [x0, z0] = [groundX - width / 2, groundZ + depth / 2];
	const elevation = createSurfaceField(GROUND_KEY, width, depth, RELIEF_CELL);
	const dry = createSurfaceField(GROUND_KEY, width, depth, RELIEF_CELL);
	dry.data.fill(terrain ? 0 : 1);
	if (!terrain) return { elevation, dry };
	const { cols, rows } = elevation;
	const extent = terrain.size / 2;
	for (let i = 0; i < elevation.data.length; i++) {
		const x = x0 + (((i % cols) + 0.5) / cols) * width;
		const z = z0 - ((Math.floor(i / cols) + 0.5) / rows) * depth;
		if (Math.abs(x) > extent || Math.abs(z) > extent) continue;
		const { height, level } = terrain.sample(x, z);
		elevation.data[i] = height;
		dry.data[i] = level !== null && height < level ? 0 : 1;
	}
	return { elevation, dry };
}

/** True when both fields have the same extent and samples. */
function isSameRelief(a: GroundRelief, b: GroundRelief): boolean {
	return (['elevation', 'dry'] as const).every(
		(name) =>
			a[name].width === b[name].width &&
			a[name].height === b[name].height &&
			a[name].data.every((value, i) => value === b[name].data[i])
	);
}

/** One loosely placed tree per patch. Flooded, built-over and crowded places stay empty. */
function groundTrees(
	ground: GroundSurface,
	occluders: readonly Occluder[],
	seed: number
): TreeSlot[] {
	const { side, minSide, jitter } = TREE_PATCH;
	const [cols, rows] = [ground.width, ground.depth].map((length) =>
		length < minSide ? 0 : Math.max(1, Math.floor(length / side))
	);
	const trees: TreeSlot[] = [];
	for (let i = 0; i < cols * rows; i++) {
		const [col, row] = [i % cols, Math.floor(i / cols)];
		const key = `${GROUND_KEY}/tree-${col}:${row}`;
		const random = rng(hashSeed(seed, 'ground-tree', key));
		const u = ((col + 0.5 + (random() - 0.5) * jitter) / cols) * ground.width;
		const v = ((row + 0.5 + (random() - 0.5) * jitter) / rows) * ground.depth;
		const slot: TreeSlot = {
			...{ key, position: pointAbove(ground, u, v, 0), pitRadius: PIT_RADIUS, lean: [0, 0] },
			scale: TREE_SCALE.from + random() * TREE_SCALE.span
		};
		if (isOpenGround(ground, u, v) && isFree(slot, occluders, trees)) trees.push(slot);
	}
	return trees;
}
