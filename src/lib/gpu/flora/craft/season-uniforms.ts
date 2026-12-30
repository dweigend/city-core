/** Live calendar day and the read-only species table shared by all seasonal materials (A8). */

import { ivec2, textureLoad, uniform } from 'three/tsl';
import { DataTexture, FloatType, type Node, RGBAFormat } from 'three/webgpu';
import { packSpeciesLut, SPECIES_LUT_ROWS } from '../../../sim/flora/contracts/phenology.ts';
import { SPECIES_LIST } from '../../../sim/flora/contracts/species-catalog.ts';

/** Columns of the species table. The first four also hold a calendar day in `w`. */
export const LUT = {
	spring: 0,
	summer: 1,
	autumn: 2,
	winter: 3,
	/** `(bud, bloom, fruit, ripe)` days. */
	dates: 4,
	/** `(end of bloom, end of fruit, days of leaf fall, autumn tint of evergreens)`. */
	ends: 5,
	/** Pigment and size of the flowers and of the fruit. */
	flower: 6,
	fruit: 7
} as const;

/** Season inputs of one renderer. Moving the day changes no buffer. */
export class SeasonUniforms {
	/** Calendar day in [0, 365]. */
	readonly dayOfYear = uniform(0);
	private readonly table = new DataTexture(
		packSpeciesLut(),
		SPECIES_LUT_ROWS,
		SPECIES_LIST.length,
		RGBAFormat,
		FloatType
	);

	/** Uploads the species table once. */
	constructor() {
		this.table.needsUpdate = true;
	}

	/** Reads one column of a species row. `species` is a catalog index. */
	read(species: Node<'float'>, column: keyof typeof LUT): Node<'vec4'> {
		return textureLoad(this.table, ivec2(LUT[column], species.add(0.5).toInt()), 0);
	}

	/** Releases the species table. Repeated calls are harmless. */
	dispose(): void {
		this.table.dispose();
	}
}
