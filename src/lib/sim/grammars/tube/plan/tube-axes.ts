/** Derives the inner axes of the solver from six sliders, the building and its seed. */

import type { Envelope } from '../../../envelope/envelope.ts';
import { tierProfile, widestProfileRing } from '../../../envelope/volume-profile.ts';
import { hashSeed } from '../../../seeded-random.ts';
import { clamp } from '../../facade/storey-bays.ts';
import { mix } from '../core/vector-math.ts';
import type { TubeParams } from '../tube-params.ts';
import {
	CANTILEVER_TRACKS,
	DUCT_TRACKS,
	FRAME_TRACKS,
	follow,
	SKIN_TRACKS,
	TRANSIT_TRACKS
} from './axis-tracks.ts';
import { ramp } from './part-ranks.ts';

/** Complete input of the solver; all axes without a unit are dimensionless in `[0, 1]`. */
export interface TubeAxes {
	/** Intensity of the exoskeleton: number of posts and steel per load. */
	readonly frame: number;
	/** Reach of bracing from storey-high bay crosses (`0`) to three-storey mega-braces (`1`). */
	readonly braceReach: number;
	/** Share of the braced fields. */
	readonly braceShare: number;
	/** Share of cells with a projecting room; the frame decides how far it may cantilever. */
	readonly infill: number;
	/** Prominence of the roof: open steel crown, plant rooms, cowls. */
	readonly crown: number;
	/** Share of the building services that run in front of the facade. */
	readonly expose: number;
	/** From one riser per cluster (`0`) to few heavy trunks (`1`). */
	readonly gather: number;
	/** From organic program asymmetry (`0`) to a regular rhythm (`1`). */
	readonly order: number;
	/** Share of the external circulation. */
	readonly transit: number;
	/** Horizontal run of circulation: drums (`0`), zigzag stairs (`0.5`), escalators (`1`). */
	readonly run: number;
	/** Depth of ribs and flutes; beyond `0.6` they grow into silos. */
	readonly relief: number;
	/** From round flutes and bends (`0`) to creased pleats and mitred hairpins (`1`). */
	readonly fold: number;
	/** From clear glass (`0`) over milky panes (`0.5`) to solid metal (`1`). */
	readonly opacity: number;
	/** Share of tubes with collars, brackets and pin hubs. */
	readonly joints: number;
	/** Target structural bay in meters. */
	readonly bay: number;
	/** Factor on every tube radius, `[0.6, 1.5]`. */
	readonly tubeScale: number;
	/** Distance of the exoskeleton axis from the wall in meters, `[0.4, 1.8]`. */
	readonly exoOffset: number;
}

/** Seeded swing of the axes to both sides; `transit` and `tubeScale` are relative. */
const SWING = {
	expose: 0.06,
	gather: 0.13,
	order: 0.18,
	crown: 0.13,
	share: 0.14,
	reach: 0.3,
	infill: 0.12,
	relief: 0.12,
	fold: 0.12,
	transit: 0.35,
	tubeScale: 0.09,
	exoOffset: 0.1,
	joints: 0.18
} as const;

/** Slenderness at which a building starts to count as a tower, and as a full one. */
const TOWER = [1.2, 3] as const;
/** Footprint edge of small and large buildings in meters. */
const FOOTPRINT = [10, 38] as const;
/** Largest share by which slenderness alone lengthens the braces. */
const TOWER_REACH = 0.45;

/** Size of a building and its seeded swing. */
interface Character {
	/** From a block (`0`) to a tower (`1`). */
	readonly tall: number;
	/** From a small (`0`) to a large footprint (`1`). */
	readonly large: number;
	/** Seeded offset of an axis, scaled by `strength`. */
	readonly swing: (name: keyof typeof SWING, strength?: number) => number;
}

/**
 * Translates the public sliders into solver axes. Every step is continuous in the sliders, so
 * morphs stay smooth. The seed shifts the axes, but keeps glass clear and absent systems absent.
 */
export function deriveAxes(params: TubeParams, envelope: Envelope): TubeAxes {
	const swing: Character['swing'] = (name, strength = 1) => {
		const roll = hashSeed(envelope.seed, 'tube-axes', name) / 0x100000000;
		return (roll * 2 - 1) * SWING[name] * strength;
	};
	const character = { ...sizeOf(envelope), swing };
	const structure = structureAxes(params, character);
	const { frame, infill } = structure;
	return {
		...structure,
		...serviceAxes(params, character),
		...skinAxes(params, character, frame),
		order: unit(0.82 - 0.25 * params.cantilever + swing('order')),
		bay: params.bay,
		joints: unit(mix(0.5, 0.75, frame) + 0.15 * infill + swing('joints'))
	};
}

function structureAxes(
	{ frame, ducts, skin, cantilever }: TubeParams,
	{ tall, swing }: Character
): Pick<TubeAxes, 'frame' | 'braceReach' | 'braceShare' | 'infill' | 'crown' | 'exoOffset'> {
	const cage = follow(FRAME_TRACKS.posts, frame);
	const rooms = follow(CANTILEVER_TRACKS.infill, cantilever);
	// Solid skins without a cage break up into color bays.
	const studios = ramp(skin, 0.82, 1) * 0.6 * (1 - cage);
	const infill = unit(Math.max(rooms, studios) + swing('infill', bell(rooms)));
	const mega = follow(FRAME_TRACKS.reach, frame);
	const reach = unit(mega + swing('reach', bell(mega)));
	// Towers brace over several storeys unless rooms fill the fields.
	const wind = TOWER_REACH * tall * ramp(frame, 0.3, 0.6) * (1 - infill);
	const weight = Math.max(mega, ramp(ducts, 0.8, 0.95));
	const crown = follow(CANTILEVER_TRACKS.crown, cantilever) + 0.15 * weight + 0.12 * tall;
	const offset = mix(0.75, 0.95, cage) + 0.2 * weight + 0.5 * infill * cage;
	return {
		frame: cage,
		braceReach: mix(reach, 1, wind),
		braceShare: unit(follow(FRAME_TRACKS.share, frame) * (1 - 0.6 * infill) + swing('share')),
		infill,
		crown: unit(crown + swing('crown')),
		exoOffset: clamp(offset + swing('exoOffset'), 0.4, 1.8)
	};
}

function serviceAxes(
	{ ducts, transit, cantilever }: TubeParams,
	{ tall, large, swing }: Character
): Pick<TubeAxes, 'expose' | 'gather' | 'transit' | 'run' | 'tubeScale'> {
	const rooms = follow(CANTILEVER_TRACKS.infill, cantilever);
	const amount = follow(TRANSIT_TRACKS.amount, transit) + 0.18 * rooms * bell(transit);
	const scale = follow(DUCT_TRACKS.scale, ducts) * mix(0.93, 1.07, large);
	return {
		expose: unit(follow(DUCT_TRACKS.expose, ducts) + swing('expose', ramp(ducts, 0, 0.3))),
		// Long risers collect more flow.
		gather: unit(follow(DUCT_TRACKS.gather, ducts) + 0.06 * tall + swing('gather')),
		transit: unit(amount * mix(0.85, 1.15, large) * (1 + swing('transit'))),
		run: follow(TRANSIT_TRACKS.run, transit),
		tubeScale: clamp(scale * (1 + swing('tubeScale')), 0.6, 1.5)
	};
}

function skinAxes(
	{ skin }: TubeParams,
	{ swing }: Character,
	cage: number
): Pick<TubeAxes, 'relief' | 'fold' | 'opacity'> {
	const fold = follow(SKIN_TRACKS.fold, skin);
	const relief = unit(follow(SKIN_TRACKS.relief, skin) + swing('relief', bell(skin)));
	return {
		// Steel in front of the skin replaces its depth.
		relief: relief * (1 - 0.8 * cage),
		fold: unit(fold + swing('fold', bell(fold))),
		opacity: follow(SKIN_TRACKS.opacity, skin)
	};
}

/** Tower and size character of a building. */
function sizeOf({ volume: { tiers } }: Envelope): Pick<Character, 'tall' | 'large'> {
	const base = tiers.reduce((low, tier) => (tier.bottomY < low.bottomY ? tier : low));
	const height = Math.max(...tiers.map(({ topY }) => topY)) - base.bottomY;
	const footprint = widestProfileRing(tierProfile(base));
	const [width, depth] = [0, 1].map((axis) => {
		const values = footprint.map((point) => point[axis]);
		return Math.max(...values) - Math.min(...values);
	});
	const slenderness = height / Math.min(width, depth);
	return { tall: ramp(slenderness, ...TOWER), large: ramp(Math.sqrt(width * depth), ...FOOTPRINT) };
}

/** Rises from `0` at both ends to `1` in the middle. */
function bell(value: number): number {
	return 4 * value * (1 - value);
}

function unit(value: number): number {
	return clamp(value, 0, 1);
}
