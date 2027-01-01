/** Derives one Envelope per City unit and keeps those of unchanged units across edits. */

import type { CityUnit } from '../city/massing.ts';
import { Envelope } from '../envelope/envelope.ts';
import { hashSeed } from '../seeded-random.ts';
import type { BuildingDesign, BuildingMatch, BuildingsInputs } from './buildings-options.ts';

/** Everything that the Envelopes of one `Buildings` node depend on. */
export interface UnitSource {
	/** Units of a City snapshot, whose identity marks an edit. */
	readonly units: readonly CityUnit[];
	/** Spacing in meters of the floor planes that City stacked the units on. */
	readonly floorHeight: number;
	readonly inputs: BuildingsInputs;
	/** Seed of the `Buildings` node. */
	readonly seed: number;
}

interface Entry {
	readonly unit: CityUnit;
	readonly design: BuildingDesign;
	readonly floorHeight: number;
	readonly envelope: Envelope;
}

/** Detached Envelope that takes its seed from its unit instead of a parent (A6). */
class UnitEnvelope extends Envelope {
	constructor(name: string, seed: number) {
		super({ name });
		this.pinnedSeed = seed;
	}
}

/** Pull cache of the derived Envelopes. */
export class UnitEnvelopes {
	private source?: UnitSource;
	private entries: ReadonlyMap<string, Entry> = new Map();
	private list: readonly Envelope[] = Object.freeze([]);

	/**
	 * Returns the same list while nothing changed. A unit keeps its Envelope object under its key,
	 * so renderers update only what an edit changed.
	 */
	read(source: UnitSource): readonly Envelope[] {
		const { units, floorHeight, inputs, seed } = source;
		const last = this.source;
		const isCurrent =
			last?.units === units &&
			last.floorHeight === floorHeight &&
			last.inputs === inputs &&
			last.seed === seed;
		if (isCurrent) return this.list;
		const known = last?.seed === seed ? this.entries : undefined;
		const entries = units.map((unit) => entryFor(unit, source, known?.get(unit.key)));
		this.entries = new Map(entries.map((entry) => [entry.unit.key, entry]));
		this.list = Object.freeze(entries.map(({ envelope }) => envelope));
		this.source = source;
		return this.list;
	}
}

function entryFor(unit: CityUnit, { inputs, floorHeight, seed }: UnitSource, last?: Entry): Entry {
	const design = inputs.styles.find(({ match }) => matches(match, unit))?.design ?? inputs.design;
	if (last?.unit === unit && last.design === design && last.floorHeight === floorHeight)
		return last;
	const { key, tiers } = unit;
	const envelope = last?.envelope ?? new UnitEnvelope(key, hashSeed(seed, 'Envelope', key));
	envelope.setValues({ volume: { tiers }, floorHeight, datum: tiers[0].bottomY, ...design });
	return { unit, design, floorHeight, envelope };
}

function matches(
	{ tag, block, minFloors = 0, maxFloors = Infinity }: BuildingMatch,
	{ tags, blockKey, floors }: CityUnit
): boolean {
	return (
		(tag === undefined || tags.includes(tag)) &&
		(block === undefined || block === blockKey) &&
		floors >= minFloors &&
		floors <= maxFloors
	);
}
