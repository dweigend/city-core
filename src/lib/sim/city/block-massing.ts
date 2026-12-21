/** Derives units and ports block by block, reusing every block that an edit left alone. */

import type { Landmass } from '../paths/landmasses.ts';
import type { Port } from '../ports.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import type { CityBlock } from './blocks.ts';
import { buildBlockUnits, type CityUnit, type MassingRules } from './massing.ts';
import { buildUnitPorts } from './unit-ports.ts';

interface BlockMassing {
	readonly block: CityBlock;
	readonly landmass: number;
	readonly units: readonly CityUnit[];
	readonly ports: readonly Port[];
}

/** All units and ports in block order, with the per-block parts that the next edit reuses. */
export interface Massing {
	readonly parts: readonly BlockMassing[];
	readonly units: readonly CityUnit[];
	readonly ports: readonly Port[];
}

const emptyMassing: Massing = Object.freeze({
	parts: Object.freeze([]),
	units: Object.freeze([]),
	ports: Object.freeze([])
});

/** Builds nothing without rules. Pass `previous` only when rules and surface are unchanged. */
export function buildMassing(
	blocks: readonly CityBlock[],
	lands: readonly Landmass[],
	rules: MassingRules | undefined,
	surface: TerrainSurface,
	previous?: Massing
): Massing {
	if (!rules) return emptyMassing;
	const landByCell = new Map(
		lands.flatMap(({ cells }, land) => [...cells].map((cell) => [cell, land] as const))
	);
	const parts = blocks.map((block, i): BlockMassing => {
		const landmass = landByCell.get(block.cell) ?? 0;
		const known = previous?.parts[i];
		if (known?.block === block && known.landmass === landmass) return known;
		const units = buildBlockUnits(block, landmass, rules);
		return { block, landmass, units, ports: buildUnitPorts(units, surface, rules.floorHeight) };
	});
	return {
		parts,
		units: Object.freeze(parts.flatMap(({ units }) => units)),
		ports: Object.freeze(parts.flatMap(({ ports }) => ports))
	};
}
