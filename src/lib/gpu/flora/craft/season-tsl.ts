/** Shader counterpart of `evaluatePhenology` with a live day. All reads run per vertex (A8). */

import { float, mix, select, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../sim/flora/contracts/species-catalog.ts';
import type { SeasonUniforms } from './season-uniforms.ts';

type Scalar = Node<'float'>;
type Row = Node<'vec4'>;

const YEAR = 365;
/** Days after a ramp start from which the ramp counts as not started. */
const RAMP_MEMORY = 250;
/** Extra red of sun-exposed Virginia creeper. Larger values clip to a flat slab. */
const SUN_BLUSH = 0.24;

/** Leaf pigments of one species with their calendar days in `w`. */
export type FoliageRows = Readonly<Record<'spring' | 'summer' | 'autumn' | 'winter' | 'ends', Row>>;

/** Color and seasonal state of foliage. */
export interface FoliageSample {
	/** Linear RGB. */
	readonly color: Node<'vec3'>;
	/** Attached share of the leaves in [0, 1], one for evergreens. */
	readonly leafScale: Scalar;
	/** Weight of the autumn pigment before leaf fall. */
	readonly turnWeight: Scalar;
}

/** Bud, bloom and fruit weights in [0, 1]. */
export interface BloomSample {
	readonly budWeight: Scalar;
	readonly bloomWeight: Scalar;
	readonly fruitWeight: Scalar;
	readonly ripeWeight: Scalar;
}

/** Reads the foliage rows of a species once per vertex. */
export function foliageRows(season: SeasonUniforms, species: Scalar): FoliageRows {
	return {
		spring: season.read(species, 'spring').toVar(),
		summer: season.read(species, 'summer').toVar(),
		autumn: season.read(species, 'autumn').toVar(),
		winter: season.read(species, 'winter').toVar(),
		ends: season.read(species, 'ends').toVar()
	};
}

/** Foliage of a species `shift` days ahead of the calendar at sun exposure `sun` in [0, 1]. */
export function sampleFoliage(
	season: SeasonUniforms,
	{ spring, summer, autumn, winter, ends }: FoliageRows,
	{ species, evergreen, shift, sun }: Record<'species' | 'evergreen' | 'shift' | 'sun', Scalar>
): FoliageSample {
	const day = wrapDay(season.dayOfYear.add(shift)).toVar();
	const fallen = winter.w.add(ends.z);
	const active = calendarWindow(day, spring.w, summer.w, winter.w, ends.z).toVar();
	const dormancy = wrapDay(spring.w.sub(winter.w)).sub(1);
	const flush = calendarWindow(day, spring.w, summer.w, winter.w, dormancy);
	const turnWeight = calendarWindow(day, autumn.w, winter.w, fallen, float(20)).mul(
		mix(float(1), ends.w, evergreen)
	);
	const drop = calendarWindow(day, winter.w, fallen, spring.w.sub(10), float(10));
	const bare = active.oneMinus().max(drop.mul(0.65)).mul(evergreen.mul(0.7).oneMinus());
	const isCreeper = species.sub(SPECIES_CATALOG['wilder-wein'].index).abs().lessThan(0.5);
	const blush = select(isCreeper, sun.mul(SUN_BLUSH), float(0)).add(1);
	const turned = autumn.rgb.mul(vec3(blush, 1, 1));
	const living = mix(mix(spring.rgb, summer.rgb, flush), turned, turnWeight);
	return {
		color: mix(living, winter.rgb, bare),
		leafScale: active.oneMinus().mul(evergreen.oneMinus()).oneMinus(),
		turnWeight
	};
}

/** Reproductive state of a species `shift` days ahead of the calendar. */
export function sampleBloom(season: SeasonUniforms, species: Scalar, shift: Scalar): BloomSample {
	const day = wrapDay(season.dayOfYear.add(shift)).toVar();
	const dates = season.read(species, 'dates').toVar();
	const ends = season.read(species, 'ends').toVar();
	const blossom = calendarWindow(day, dates.x, dates.y, ends.x.sub(10), float(10)).toVar();
	const open = calendarRamp(day, dates.x, dates.y).toVar();
	const fruitWeight = calendarWindow(day, dates.z, dates.w, ends.y.sub(18), float(18)).toVar();
	return {
		budWeight: blossom.mul(open.oneMinus()),
		bloomWeight: blossom.mul(open),
		fruitWeight,
		ripeWeight: fruitWeight.mul(calendarRamp(day, dates.z, dates.w))
	};
}

function wrapDay(value: Scalar): Scalar {
	return value.sub(value.div(YEAR).floor().mul(YEAR));
}

function calendarRamp(day: Scalar, start: Scalar, end: Scalar): Scalar {
	const span = wrapDay(end.sub(start));
	const elapsed = wrapDay(day.sub(start));
	const rise = smoothstep(float(0), span.max(1e-4), elapsed);
	const started = select(elapsed.greaterThan(RAMP_MEMORY), float(0), rise);
	return select(span.lessThanEqual(1e-4), float(1), started);
}

/** Rises from `start` to `end` and falls over `span` days from `fall` on. */
function calendarWindow(
	day: Scalar,
	start: Scalar,
	end: Scalar,
	fall: Scalar,
	span: Scalar
): Scalar {
	const total = wrapDay(fall.add(span).sub(start));
	const offset = wrapDay(fall.sub(start));
	const elapsed = wrapDay(day.sub(start));
	const rise = smoothstep(float(0), wrapDay(end.sub(start)).max(1), elapsed);
	const fade = smoothstep(offset, offset.add(1).max(total), elapsed);
	return select(elapsed.greaterThanEqual(total), float(0), rise.mul(fade.oneMinus()));
}
