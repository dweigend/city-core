/** Free planting ground of one deck or meadow: borders, obstacles and the footprints already taken (A2). */

import type { Vec2, Vec3 } from '../../../ports.ts';
import { isDry, pointAbove } from '../../contracts/ground-relief.ts';
import { nearestOpening } from '../../contracts/opening-distance.ts';
import { type PlantingSurface, SOIL_DEPTH } from '../../contracts/surfaces.ts';

/** Plants of one layer keep apart, while different layers nestle into each other. */
export type DeckLayer = 'shrub' | 'grass' | 'cushion';

interface Footprint {
	readonly u: number;
	readonly v: number;
	readonly radius: number;
	readonly layer: DeckLayer;
}

/** Share of both radii that plants of different layers keep between each other. */
const NESTLING = 0.62;
/** Depth of the plant roots below the soil surface in meters. */
const ROOT_DEPTH = 0.02;

/** Planting ground of one deck in local meters. */
export class DeckBed {
	/** Planted deck area in square meters, at least one. */
	readonly area: number;
	private readonly footprints: Footprint[] = [];

	/** Creates an empty bed on a deck. */
	constructor(private readonly deck: PlantingSurface) {
		this.area = Math.max(1, deck.width * deck.depth);
	}

	/** Shorter side of the deck in meters. */
	get shortSide(): number {
		return Math.min(this.deck.width, this.deck.depth);
	}

	/** Random point inside the planting border. */
	sample(random: () => number): Vec2 {
		const { margin, width, depth } = this.deck;
		return [
			margin + random() * Math.max(0.01, width - margin * 2),
			margin + random() * Math.max(0.01, depth - margin * 2)
		];
	}

	/** Reserves a round footprint and returns whether the ground was free. */
	claim([u, v]: Vec2, radius: number, clearance: number, layer: DeckLayer): boolean {
		if (this.borderDistance(u, v) < 0 || !isDry(this.deck, u, v)) return false;
		if (nearestOpening(this.deck.obstacles, u, v).distance < clearance) return false;
		const collides = this.footprints.some((other) => {
			const gap = (other.radius + radius) * (other.layer === layer ? 1 : NESTLING);
			return (other.u - u) ** 2 + (other.v - v) ** 2 < gap * gap;
		});
		if (collides) return false;
		this.footprints.push({ u, v, radius, layer });
		return true;
	}

	/** Distance in meters to the nearest border or obstacle. */
	edgeDistance([u, v]: Vec2): number {
		return Math.min(this.borderDistance(u, v), nearestOpening(this.deck.obstacles, u, v).distance);
	}

	/** World position of a plant root, in the soil bed of a deck or directly in the ground. */
	rootAt([u, v]: Vec2): Vec3 {
		return pointAbove(this.deck, u, v, (this.deck.relief ? 0 : SOIL_DEPTH) - ROOT_DEPTH);
	}

	private borderDistance(u: number, v: number): number {
		const { margin, width, depth } = this.deck;
		return Math.min(u, width - u, v, depth - v) - margin;
	}
}
