/** Counts what a flora plan contains, for diagnostics and tests. */

import type { FloraLayers } from './flora-plan.ts';

/** Element counts of one plan. */
export interface FloraStats {
	/** Buildings with at least one planted wall, ledge or deck. Houses that only cast shade do not count. */
	readonly buildings: number;
	readonly walls: number;
	readonly skippedPartyWalls: number;
	readonly openings: number;
	readonly decks: number;
	/** Authored ground areas. */
	readonly grounds: number;
	readonly cohorts: number;
	readonly climbers: number;
	readonly hangingStrands: number;
	/** Tussocks, cushions and shrubs. */
	readonly deckPlants: number;
	readonly trees: number;
	/** Lichens, mosses and joint tufts. */
	readonly pioneers: number;
	readonly blossoms: number;
	/** Placed elements, beds and cisterns. */
	readonly hardware: number;
}

/** Counts the elements of all layers. */
export function floraStats(layers: FloraLayers): FloraStats {
	const { surfaces, succession, climbing, hanging, deck, tree, pioneers, blossoms } = layers;
	const { beds, items, cisterns } = layers.hardware;
	const planted = [...surfaces.walls, ...surfaces.ledges, ...surfaces.decks];
	return Object.freeze({
		buildings: new Set(planted.map(({ building }) => building)).size,
		walls: surfaces.walls.length,
		skippedPartyWalls: surfaces.skippedPartyWalls,
		openings: surfaces.walls.reduce((sum, { openings }) => sum + openings.length, 0),
		decks: surfaces.decks.length,
		grounds: surfaces.grounds.length,
		cohorts: succession.cohorts.length,
		climbers: climbing.strandCount,
		hangingStrands: hanging.strandCount,
		deckPlants: deck.tussockCount + deck.cushionCount + deck.shrubCount,
		trees: tree.treeCount,
		pioneers: pioneers.lichenCount + pioneers.mossCount + pioneers.tuftCount,
		blossoms: blossoms.total,
		hardware: beds.length + items.length + cisterns.length
	});
}
