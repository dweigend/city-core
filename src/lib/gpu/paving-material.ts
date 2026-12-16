/** Samples a fixed world-XZ mask on terrain, flat ground and bridges. Only style uniforms vary live. */

import {
	color,
	cos,
	float,
	fwidth,
	ivec2,
	mix,
	positionWorld,
	sin,
	smoothstep,
	texture,
	textureLoad,
	uniform,
	uniformTexture,
	vec2
} from 'three/tsl';
import { type Node, Vector2 } from 'three/webgpu';
import type { PathsUniforms } from './flow-style.ts';
import type { PavingMask } from './paving-mask.ts';
import { ink, stairs } from './ribbon-selection.ts';

type Scalar = Node<'float'>;
type Tint = Node<'vec3'>;

/** Ground and deck shading functions stay stable across mask rebuilds by updating live bindings. */
export interface PavingMaterial {
	/** Minimum side for the flat fallback ground to cover the authored Grid. */
	readonly extent: number;
	/** Rebinds the underlying mask texture and world frame without recompiling shaders. */
	bind(mask: PavingMask): void;
	/** Composites dry street paint over the existing ground tint. */
	ground(tint: Tint): Tint;
	/** Blends ground demand into the deck palette at each ramp. */
	deck(paint: Tint): Tint;
}

const stone = 0xf1ede3;
const orange = 0xec6a22;
const heatRadius = 5;
const curb = 0.16;

/** Creates TSL expressions once per overlay, updating texture and frame bindings in place. */
export function pavingMaterial(mask: PavingMask, style: PathsUniforms): PavingMaterial {
	const map = uniformTexture(mask.target.texture);
	const center = uniform(new Vector2(...mask.frame.center));
	const size = uniform(mask.frame.size);
	const pixels = uniform(mask.frame.pixels);
	const level = uniform(mipLevel(mask));
	const { flow, glow, code, coverage, exact } = sampleMask(map, center, size, pixels, level, style);
	let extent = maskExtent(mask);
	return {
		get extent() {
			return extent;
		},
		bind(next) {
			map.value = next.target.texture;
			center.value.set(...next.frame.center);
			size.value = next.frame.size;
			pixels.value = next.frame.pixels;
			level.value = mipLevel(next);
			extent = maskExtent(next);
		},
		ground(tint) {
			const halo = glow.mul(style.warmth);
			const rank = exact.r.div(exact.a.max(1 / 255)).clamp();
			const paint = palette(style.mode, code, flow, exact.b, halo, rank).mul(treads(exact.b));
			const shade = coverage
				.mul(coverage.oneMinus())
				.mul(4 * curb)
				.oneMinus();
			return mix(tint, paint, coverage).mul(shade);
		},
		deck(paint) {
			const volume = mix(flow, paint.g, paint.b);
			const raised = palette(style.mode, paint.r, volume, float(0), float(0));
			return mix(color(stone), raised, style.blend);
		}
	};
}

function maskExtent({ frame: { center, size } }: PavingMask): number {
	return size + 2 * Math.max(Math.abs(center[0]), Math.abs(center[1]));
}

function mipLevel({ frame: { pixels, size } }: PavingMask): number {
	return Math.max(0, Math.log2((heatRadius * pixels) / size));
}

function sampleMask(
	map: ReturnType<typeof uniformTexture>,
	center: Node<'vec2'>,
	size: Scalar,
	pixels: Scalar,
	level: Scalar,
	style: PathsUniforms
) {
	const coordinates = positionWorld.xz.sub(center).div(size).add(0.5);
	const inside = coordinates.sub(0.5).abs().lessThanEqual(vec2(0.5)).all();
	const sample = texture(map, coordinates);
	const nearby = texture(map, coordinates).level(level);
	const flow = nearby.g.div(nearby.a.max(1 / 255)).clamp();
	const glow = nearby.r
		.div(nearby.a.max(1 / 255))
		.mul(255)
		.sub(ink.stone)
		.div(ink.major - ink.stone)
		.clamp();
	// Filter coverage and ribbon edges. Class and tread direction use an unfiltered load.
	const address = ivec2(coordinates.mul(pixels).clamp(0, pixels.sub(1)));
	const exact = textureLoad(map, address, 0);
	const code = sample.r.div(sample.a.max(1 / 255)).clamp();
	const amount = sample.r
		.mul(255 / ink.stone)
		.min(sample.a)
		.mul(style.blend);
	const coverage = inside.select(amount, float(0));
	return { flow, glow, code, coverage, exact };
}

function palette(
	mode: Scalar,
	code: Scalar,
	flow: Scalar,
	stair: Scalar,
	warmth: Scalar,
	rank: Scalar = code
): Tint {
	const edge = fwidth(code)
		.mul(0.75)
		.max(1 / 1024);
	const transition = (low: number, high: number) => {
		const middle = float((low + high) / 510);
		const radius = edge.min((high - low) / 510);
		return smoothstep(middle.sub(radius), middle.add(radius), code);
	};
	const stripe = transition(ink.plaza, ink.minor);
	const sidewalk = mix(color(stone), color(0xf6dcc4), warmth);
	const plaza = mix(sidewalk, color(0xf5dfbd), transition(ink.stone, ink.plaza));
	const walk = mix(plaza, color(orange), stripe);
	const minor = rank.greaterThan((ink.plaza + ink.minor) / 510);
	const major = rank.greaterThan((ink.minor + ink.major) / 510);
	const hierarchy = major.select(
		color(orange).rgb,
		minor.select(color(0xeaae68).rgb, color(stone).rgb)
	);
	const profile = stair.greaterThan(0.75).select(color(0xc97633).rgb, color(0xb9d1c9).rgb);
	return mode
		.equal(0)
		.select(walk, mode.equal(1).select(heat(flow), mode.equal(2).select(hierarchy, profile)));
}

function heat(flow: Scalar): Tint {
	const step = flow.mul(3);
	const sand = mix(color(0xf0dfba), color(0xf5b84c), step.clamp());
	const amber = mix(sand, color(0xeb6e2a), step.sub(1).clamp());
	return mix(amber, color(0xd9381e), step.sub(2).clamp());
}

/** Project a metric pitch along the uphill axis, fading treads before they become subpixel. */
function treads(encoded: Scalar): Scalar {
	const angle = encoded
		.mul(255)
		.sub(stairs.first)
		.mul(Math.PI / stairs.steps);
	const station = positionWorld.xz.dot(vec2(cos(angle), sin(angle))).div(stairs.pitch);
	const rate = fwidth(station).max(0.0001);
	const offset = station.fract().sub(0.5).abs();
	const stroke = smoothstep(float(0.1).sub(rate), float(0.1).add(rate), offset).oneMinus();
	const fade = smoothstep(0.22, 0.48, rate).oneMinus();
	return encoded.greaterThan(0.75).select(stroke.mul(fade).mul(-0.54).add(1), float(1));
}
