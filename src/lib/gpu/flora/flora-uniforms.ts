/** Live inputs of all flora shaders on one renderer: season, growth, wind, water and look (A8). */

import { uniform } from 'three/tsl';
import { Vector2 } from 'three/webgpu';
import { type LayerGrowth, layerGrowth } from '../../sim/flora/ecology/timeline.ts';
import type { WindField } from '../../sim/flora/physics/wind-field.ts';
import type { ShadowReceiver } from '../shadow-receiver.ts';
import { CraftUniforms } from './craft/craft-style.ts';
import { SeasonUniforms } from './craft/season-uniforms.ts';
import type { FloraStyle } from './flora-style.ts';

/** Leaf length in meters without abstraction. The graphic look uses fewer, bolder shapes. */
const LEAF_LENGTH = 0.27;
/** Half width of a grass blade in meters without abstraction. */
const BLADE_WIDTH = 0.028;
/** Years after which moss covers all damp masonry. */
const MOSS_YEARS = 18;
/** Fall speed of water streaks, and vitality of an algae culture without a pump. */
const WATER_FLOW = 0.72;
const RESTING_CULTURE = 0.4;

/** Resolved inputs of one frame. */
export interface FloraLook
	extends Pick<FloraStyle, 'style' | 'abstraction' | 'showWater'>,
		Record<'dayOfYear' | 'years', number> {
	readonly wind: WindField;
}

/** Uniform nodes that every flora material reads. Updating them uploads no buffer. */
export class FloraUniforms {
	readonly craft: CraftUniforms;
	readonly season = new SeasonUniforms();
	/** Growth of every layer in [0, 1]. */
	readonly growth = {
		pioneers: uniform(0),
		climbers: uniform(0),
		hanging: uniform(0),
		decks: uniform(0),
		trees: uniform(0)
	};
	/** Lengths in meters. */
	readonly leafSize = uniform(LEAF_LENGTH);
	readonly bladeWidth = uniform(BLADE_WIDTH);
	/** Cluster size factor. Fewer details need larger blossoms to stay readable. */
	readonly blossomScale = uniform(1);
	/** Moss cover of damp masonry in [0, 1]. */
	readonly moss = uniform(0);
	/** Fall speed of water, zero while water is hidden. */
	readonly flow = uniform(WATER_FLOW);
	/** Gas flow and vitality of the algae culture in [0, 1]. */
	readonly algae = uniform(1);
	readonly windStrength = uniform(0);
	/** Unit direction in world XZ. */
	readonly windDirection = uniform(new Vector2(1, 0));
	readonly turbulence = uniform(0);

	/** Shares the shadow lookup of the owning renderer with all materials. */
	constructor(shadowReceiver: ShadowReceiver) {
		this.craft = new CraftUniforms(shadowReceiver);
	}

	/** Writes the inputs of one frame. */
	update({ dayOfYear, years, style, abstraction, showWater, wind }: FloraLook): void {
		const growth = layerGrowth(years);
		for (const layer of Object.keys(growth) as (keyof LayerGrowth)[]) {
			this.growth[layer].value = growth[layer];
		}
		this.season.dayOfYear.value = dayOfYear;
		this.craft.select(style);
		this.craft.abstraction.value = abstraction;
		this.leafSize.value = LEAF_LENGTH * (1 + 0.35 * abstraction);
		this.bladeWidth.value = BLADE_WIDTH * (1 + 0.3 * abstraction);
		this.blossomScale.value = 0.95 + 0.4 * abstraction;
		this.moss.value = Math.min(1, Math.sqrt(years / MOSS_YEARS));
		this.flow.value = showWater ? WATER_FLOW : 0;
		this.algae.value = showWater ? 1 : RESTING_CULTURE;
		this.windStrength.value = wind.strength;
		this.windDirection.value.set(wind.x, wind.z);
		this.turbulence.value = wind.turbulence;
	}

	/** Releases the species table. Repeated calls are harmless. */
	dispose(): void {
		this.season.dispose();
	}
}
