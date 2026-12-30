/** Color and size of single leaves over the year, with patches that turn earlier or later (A8). */

import { float, mix, mx_noise_float, select, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../sim/flora/contracts/species-catalog.ts';
import { luminance } from './craft-style.ts';
import { ink } from './gouache-shading.ts';
import { type FoliageRows, foliageRows, sampleFoliage } from './season-tsl.ts';
import type { SeasonUniforms } from './season-uniforms.ts';

type Scalar = Node<'float'>;
type Pigment = Node<'vec3'>;

/** Days by which neighboring patches of one deciduous plant turn earlier or later. */
const PATCH_DAYS = 14;
/** Days by which single leaves differ. */
const LEAF_DAYS = 10;
/** Shaded autumn leaves deepen by this factor; sunlit ones shift toward the amber ink. */
const TURN_COOL = vec3(0.72, 0.62, 0.9);
const TURN_AMBER = ink(0xf0a24a);
/** Sun exposure of the best-lit leaves. */
const EXPOSURE = 0.75;
/** Earth pigment that calms pure greens, relative to the luminance of the leaf. */
const OLIVE = vec3(1.7, 0.94, 0.4);
/** Hue spread between bluish shade leaves and yellowish light leaves of one plant. */
const SHADY_LEAF = vec3(0.84, 0.95, 1.12);
const SUNNY_LEAF = vec3(1.3, 1.08, 0.7);

/** What decides the look of one leaf. */
export interface LeafTraits {
	/** `SPECIES_CATALOG` index. */
	readonly species: Scalar;
	/** Evergreen share in [0, 1]. */
	readonly evergreen: Scalar;
	/** Stable random value in [0, 1]. */
	readonly tone: Scalar;
	/** World position in meters. Neighbors turn color together. */
	readonly at: Node<'vec3'>;
}

/** Linear color and size factor of one leaf. Leaves of a plant fall one after the other. */
export function seasonalFoliage(
	season: SeasonUniforms,
	traits: LeafTraits
): { readonly color: Pigment; readonly scale: Scalar } {
	const { species, evergreen, tone, at } = traits;
	const rows = foliageRows(season, species);
	const patch = mx_noise_float(at.mul(0.9)).mul(evergreen.oneMinus()).toVar();
	const shift = tone.sub(0.5).mul(LEAF_DAYS).add(patch.mul(PATCH_DAYS)).toVar();
	const sample = sampleFoliage(season, rows, {
		species,
		evergreen,
		shift,
		sun: tone.mul(EXPOSURE)
	});
	const fresh = youngShoot(season.dayOfYear.add(shift), rows, sample.color, evergreen).toVar();
	const warmth = tone.mul(0.7).add(patch.mul(0.9)).add(0.15).clamp();
	const autumn = mix(fresh.mul(TURN_COOL), mix(fresh, TURN_AMBER, 0.2), warmth);
	const turned = mix(fresh, autumn, sample.turnWeight).mul(mix(float(0.86), float(1.16), tone));
	const calmed = mix(turned, OLIVE.mul(luminance(turned)), 0.15);
	const start = tone.mul(0.7);
	const attached = smoothstep(start, start.add(0.3), sample.leafScale);
	return {
		color: calmed.mul(mix(SHADY_LEAF, SUNNY_LEAF, tone)),
		scale: mix(attached, sample.leafScale, evergreen).toVar()
	};
}

/** Evergreen share of a tree or climber species. Only ivy keeps its leaves. */
export function evergreenShare(species: Scalar): Scalar {
	const isIvy = species.sub(SPECIES_CATALOG.efeu.index).abs().lessThan(0.5);
	return select(isIvy, float(1), float(0));
}

/** Keeps the first small leaves green, which the bare winter color would tint brown. */
function youngShoot(
	day: Scalar,
	{ spring, summer, autumn }: FoliageRows,
	base: Pigment,
	evergreen: Scalar
): Pigment {
	const green = mix(spring.rgb, summer.rgb, smoothstep(spring.w, summer.w, day));
	const newYear = smoothstep(float(20), spring.w, day);
	const beforeTurn = smoothstep(summer.w, autumn.w, day).oneMinus();
	return mix(base, green, newYear.mul(beforeTurn).mul(evergreen.oneMinus()));
}
