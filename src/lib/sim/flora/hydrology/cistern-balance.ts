/** Balances roof inflow, irrigation demand and mains water for the cisterns of all buildings. */

import type { Cistern, DripLine } from '../contracts/surfaces.ts';
import type { CisternState } from './hydrology-types.ts';
import type { DeckWater } from './roof-runoff.ts';

/** Irrigation of one balance period, in liters. */
export interface IrrigationBalance {
	readonly cisterns: readonly CisternState[];
	/** Delivered share of the nominal drip rate, by building. */
	readonly supply: ReadonlyMap<string, number>;
	/** Captured roof water that no cistern could hold. */
	readonly overflowLiters: number;
	/** Mains water for buildings without a cistern. */
	readonly mainsLiters: number;
}

/** Irrigation hours in one balance period. */
const IRRIGATION_HOURS = 1;
const DRY = 1e-6;

/** Every cistern stores the roofs of its building first; its drip lines then draw it down. */
export function balanceIrrigation(
	cisterns: readonly Cistern[],
	dripLines: readonly DripLine[],
	decks: readonly DeckWater[],
	irrigation: number
): IrrigationBalance {
	const demands = sumBy(dripLines, (line) => nominalLiters(line) * irrigation);
	const inflows = sumBy(
		decks.map(({ deck, capturedLiters }) => ({ building: deck.building, capturedLiters })),
		({ capturedLiters }) => capturedLiters
	);
	const states = cisterns.map((cistern) =>
		settle(cistern, inflows.get(cistern.building) ?? 0, demands.get(cistern.building) ?? 0)
	);
	const drawn = new Map(states.map(({ building, drawnLiters }) => [building, drawnLiters]));
	const mains = [...demands].filter(([building]) => !drawn.has(building));
	const captured = [...inflows.values()].reduce((sum, liters) => sum + liters, 0);
	const kept = states.reduce((sum, state) => sum + state.storedLiters + state.drawnLiters, 0);
	return {
		cisterns: states,
		supply: new Map(
			[...demands].map(([building, demand]) => {
				const delivered = drawn.get(building) ?? demand;
				return [building, demand > DRY ? (irrigation * delivered) / demand : 0];
			})
		),
		overflowLiters: captured - kept,
		mainsLiters: mains.reduce((sum, [, liters]) => sum + liters, 0)
	};
}

/** Nominal output of one drip line in a balance period. */
export function nominalLiters({ litersPerHourPerMeter, u0, u1 }: DripLine): number {
	return litersPerHourPerMeter * (u1 - u0) * IRRIGATION_HOURS;
}

function settle(cistern: Cistern, inflowLiters: number, demand: number): CisternState {
	const available = Math.min(cistern.capacityLiters, inflowLiters);
	const drawnLiters = Math.min(available, demand);
	const storedLiters = available - drawnLiters;
	return {
		...cistern,
		inflowLiters,
		drawnLiters,
		storedLiters,
		fill: storedLiters / cistern.capacityLiters,
		overflowLiters: inflowLiters - available
	};
}

function sumBy<T extends { readonly building: string }>(
	items: readonly T[],
	litersOf: (item: T) => number
): ReadonlyMap<string, number> {
	const sums = new Map<string, number>();
	for (const item of items) {
		sums.set(item.building, (sums.get(item.building) ?? 0) + litersOf(item));
	}
	return sums;
}
