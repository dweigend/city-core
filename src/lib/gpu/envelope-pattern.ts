/**
 * Metric GPU surface patterns evaluated in TSL (B5 built-ins, A7/A8):
 * `brick`, `corrugated`, `perforated` (alpha-tested see-through curtain holes), and `formwork`.
 * Operates on metric `(u, v)` coordinates in meters so patterns never stretch across scope sizes.
 */

import {
	abs,
	float,
	floor,
	fract,
	hash,
	length,
	max,
	min,
	mod,
	select,
	sin,
	smoothstep,
	step,
	vec2
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { SurfacePattern } from '../sim/envelope/grammar-rules.ts';

/** Numeric GPU shader IDs stored in `EnvelopeUniforms`'s live `pattern` uniformArray. */
export const PATTERN_IDS: Readonly<Record<SurfacePattern, number>> = Object.freeze({
	none: 0,
	brick: 1,
	corrugated: 2,
	perforated: 3,
	formwork: 4
});

/** Default metric repeat pitch in meters for each surface pattern. */
export const DEFAULT_PATTERN_SCALE: Readonly<Record<SurfacePattern, number>> = Object.freeze({
	none: 1,
	brick: 0.24,
	corrugated: 0.16,
	perforated: 0.14,
	formwork: 1.2
});

/** Default pattern visual contrast in `[0, 1]`. */
export const DEFAULT_PATTERN_STRENGTH = 0.35;

/** TSL shader outputs returned by `evaluateSurfacePattern`. */
export interface PatternResult {
	/** Multiplier applied to the material's base color. */
	readonly shade: Node<'float'>;
	/** Additive change to the palette roughness. */
	readonly roughnessDelta: Node<'float'>;
	/** Coverage mask for perforated panels, one for solid patterns. */
	readonly opacity: Node<'float'>;
}

const TWO_PI = Math.PI * 2;

/**
 * Evaluates the live TSL surface pattern from metric `metricUv` (meters) and `config`
 * (`vec4(patternId, scaleMeters, strength, opacity)`).
 */
export function evaluateSurfacePattern(
	metricUv: Node<'vec2'>,
	config: Node<'vec4'>
): PatternResult {
	const id = config.x;
	const scale = max(config.y, float(0.02));
	const strength = config.z;

	const brick = evalBrick(metricUv, scale, strength);
	const corrugated = evalCorrugated(metricUv, scale, strength);
	const perforated = evalPerforated(metricUv, scale, strength);
	const formwork = evalFormwork(metricUv, scale, strength);

	const isBrick = id.greaterThan(0.5).and(id.lessThan(1.5));
	const isCorrugated = id.greaterThan(1.5).and(id.lessThan(2.5));
	const isPerforated = id.greaterThan(2.5).and(id.lessThan(3.5));
	const isFormwork = id.greaterThan(3.5);

	const shade = select(
		isBrick,
		brick.shade,
		select(
			isCorrugated,
			corrugated.shade,
			select(isPerforated, perforated.shade, select(isFormwork, formwork.shade, float(1)))
		)
	);
	const roughnessDelta = select(
		isBrick,
		brick.roughnessDelta,
		select(
			isCorrugated,
			corrugated.roughnessDelta,
			select(isFormwork, formwork.roughnessDelta, float(0))
		)
	);
	const opacity = select(isPerforated, perforated.opacity, float(1));
	return { shade, roughnessDelta, opacity };
}

function evalBrick(uv: Node<'vec2'>, scale: Node<'float'>, strength: Node<'float'>) {
	const rowCoord = uv.y.div(scale.mul(0.34));
	const row = floor(rowCoord);
	const colCoord = uv.x.div(scale).add(mod(row, float(2)).mul(0.5));
	const col = floor(colCoord);
	const fu = fract(colCoord);
	const fv = fract(rowCoord);
	const mortar = max(step(fu, float(0.055)), step(fv, float(0.11)));
	const tone = hash(row.mul(131.0).add(col).add(17.0)).sub(0.5).mul(0.16);
	const shade = float(1).add(tone.mul(strength)).sub(mortar.mul(strength).mul(0.42));
	return { shade, roughnessDelta: mortar.mul(0.1) };
}

function evalCorrugated(uv: Node<'vec2'>, scale: Node<'float'>, strength: Node<'float'>) {
	const wave = sin(uv.x.div(scale).mul(TWO_PI));
	const shade = float(1).add(wave.mul(strength).mul(0.32));
	return { shade, roughnessDelta: abs(wave).mul(-0.08).mul(strength) };
}

function evalPerforated(uv: Node<'vec2'>, scale: Node<'float'>, strength: Node<'float'>) {
	const gy = uv.y.div(scale);
	const row = floor(gy);
	const gx = uv.x.div(scale).add(mod(row, float(2)).mul(0.5));
	const cell = vec2(fract(gx).sub(0.5), fract(gy).sub(0.5));
	const dist = length(cell);
	const radius = float(0.22).add(strength.mul(0.18));
	const opacity = step(radius, dist);
	const rim = smoothstep(radius, radius.add(0.08), dist);
	const shade = float(0.84).add(rim.mul(0.16));
	return { shade, opacity };
}

function evalFormwork(uv: Node<'vec2'>, scale: Node<'float'>, strength: Node<'float'>) {
	const px = uv.x.div(scale);
	const py = uv.y.div(scale.mul(0.5));
	const fu = fract(px);
	const fv = fract(py);
	const seam = max(step(fu, float(0.014)), step(fv, float(0.024)));
	const tieA = length(vec2(fu.sub(0.25).mul(2), fv.sub(0.5)));
	const tieB = length(vec2(fu.sub(0.75).mul(2), fv.sub(0.5)));
	const tie = float(1).sub(step(float(0.065), min(tieA, tieB)));
	const shade = float(1).sub(seam.mul(strength).mul(0.35)).sub(tie.mul(strength).mul(0.45));
	return { shade, roughnessDelta: seam.mul(0.08) };
}
