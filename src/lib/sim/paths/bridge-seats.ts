/** Rechecks deck profiles on the final street centers and records passable bank junctions. */

import { distance, type Point } from '../grid/planar-geometry.ts';
import { groundHeight } from '../grid/terrain-trace.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import {
	type Approach,
	approach,
	type BridgeSection,
	bridgeAxis,
	continueQuay
} from './bridge-axis.ts';
import { type BridgeDeck, deckHeight, fitDeck, slab } from './bridge-deck.ts';
import type { CrossingPlan } from './crossings.ts';
import type { PathsInputs } from './path-options.ts';
import type { Graph, Junction, PathNetwork, Street } from './street-graph.ts';
import type { StreetWidth } from './street-widths.ts';

/** Final bridge profile shared by the graph, clearance queries and the renderer. */
export interface Bridge {
	/** Traversable link between the two banks. */
	readonly edge: Street;
	/** Surveyed center and rail profile. */
	readonly deck: BridgeDeck;
	/** Required radius at either bridgehead, in meters. */
	readonly rampReserve: number;
}

/** One fitted approach. Low landings divert marked walks to the level foot. */
export interface Bridgehead {
	/** Bank junction and the street supporting its foot. */
	readonly node: Junction;
	readonly street: Street;
	/** Foot and opposite endpoint in the deck's survey. */
	readonly seat: BridgeSection;
	readonly far: Point;
	/** Unit heading from the foot onto the deck. */
	readonly tangent: Point;
	/** Meters between the slab underside and ground at the bank. */
	readonly clearance: number;
	/** True when clearance falls below standing height. */
	readonly low: boolean;
	readonly deck: BridgeDeck;
}

const standingHeight = 2.4;

/** Applies asymmetric widths after the demand pass. A failed adjustment keeps the surveyed deck. */
export function seatBridges(
	graph: Graph,
	crossings: readonly CrossingPlan[],
	widths: readonly StreetWidth[],
	surface: TerrainSurface,
	inputs: PathsInputs
): readonly Bridge[] {
	return Object.freeze(
		crossings.map(({ index, axes, deck, rampReserve }) => {
			const edge = graph.edges[index];
			const start = approach(edge.from, axes[0], widths);
			const end = approach(edge.to, axes[1], widths);
			const fit = (first: Approach, last: Approach) =>
				fitDeck(surface, bridgeAxis(first, last, inputs.bridgeWidth), inputs);
			let result = deck;
			if (start.link || end.link) {
				const first = continueQuay(edge.from, start, widths);
				const last = continueQuay(edge.to, end, widths);
				const adjusted = fit(first, last);
				const shifted = first !== start || last !== end;
				result = adjusted ?? (shifted ? fit(start, end) : undefined) ?? deck;
			}
			edge.length = result.span;
			edge.slope = result.grade;
			for (const section of result.sections) {
				Object.freeze(section.point);
				Object.freeze(section.normal);
				Object.freeze(section);
			}
			Object.freeze(result.sections);
			return Object.freeze({ edge, deck: Object.freeze(result), rampReserve });
		})
	);
}

/** Samples the underside at the station nearest the actual bank, including a bent ramp. */
export function bridgeheads(
	network: PathNetwork,
	bridges: readonly Bridge[],
	surface: TerrainSurface
): readonly Bridgehead[] {
	const heads: Bridgehead[] = [];
	for (const { edge, deck } of bridges) {
		const start = deck.sections[0];
		const end = deck.sections[deck.sections.length - 1];
		const record = (node: Junction, seat: BridgeSection, opposite: BridgeSection, sign: number) => {
			if (seat.street === undefined) return;
			const street = network.edges[seat.street];
			const clearance = headroom(surface, deck, node);
			const tangent: Point = [sign * seat.normal[1], -sign * seat.normal[0]];
			const low = clearance < standingHeight;
			heads.push(
				Object.freeze({
					node,
					seat,
					street,
					deck,
					clearance,
					low,
					tangent: Object.freeze(tangent),
					far: opposite.point
				})
			);
		};
		record(edge.from, start, end, 1);
		record(edge.to, end, start, -1);
	}
	return Object.freeze(heads);
}

function headroom(surface: TerrainSurface, deck: BridgeDeck, node: Junction): number {
	const station = deck.sections.reduce((best, next) =>
		distance(best.point, node.point) < distance(next.point, node.point) ? best : next
	);
	return deckHeight(deck, station.at) - slab.thickness - groundHeight(surface, ...node.point);
}
