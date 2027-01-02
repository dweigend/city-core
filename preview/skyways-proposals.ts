/** Chooses which docking ports the Skyways host tries to connect next. */

import type { PortRef, SkywayTopology, UnitRef } from '#lib';

/** Two docks on the same floor of different units. */
export type PortPair = readonly [from: PortRef, to: PortRef];
/** Two units that a skyway could bring closer. */
export type UnitPair = readonly [first: UnitRef, second: UnitRef];

/** Ground walks worth a shortcut in meters, and the attempts per unit pair. */
export const defaults = { shortcut: [10, 65], proposalsPerPair: 4 } as const;

/** Unit pairs a skyway could shorten, nearest first. */
export function rankUnitPairs(topology: SkywayTopology): UnitPair[] {
	const units = new Map(topology.units.map((unit) => [unit.key, unit]));
	const [shortest, longest] = defaults.shortcut;
	const pairs = new Map<string, UnitPair>();
	const walks = topology.ground.filter(({ length }) => length >= shortest && length <= longest);
	for (const { from, to } of walks.sort((one, other) => one.length - other.length)) {
		const [first, second] = [units.get(from), units.get(to)];
		if (!first || !second || first.ports.length < 2 || second.ports.length < 2) continue;
		const key = pairKey(from, to);
		if (!pairs.has(key)) pairs.set(key, [first, second]);
	}
	return [...pairs.values()];
}

/**
 * Lists pairs of free docks on a shared floor, upper floors first.
 *
 * @param busy - Port keys that already carry a link.
 * @param rejected - `pairKey()` of port pairs the planner ruled out for good.
 */
export function pairPorts(
	[first, second]: UnitPair,
	busy: ReadonlySet<string>,
	rejected: ReadonlySet<string>
): PortPair[] {
	const isFree = ({ key, kind }: PortRef) => kind !== 'core' && kind !== 'ground' && !busy.has(key);
	const starts = first.ports.filter(isFree).sort((one, other) => other.level - one.level);
	const ends = second.ports.filter(isFree);
	return starts
		.flatMap((from) => ends.map((to): PortPair => [from, to]))
		.filter(([from, to]) => from.level === to.level && !rejected.has(pairKey(from.key, to.key)))
		.slice(0, defaults.proposalsPerPair);
}

/** Key of a pair of units or ports in either order. */
export function pairKey(first: string, second: string): string {
	return first < second ? `${first}|${second}` : `${second}|${first}`;
}
