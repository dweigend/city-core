/** Petal outlines and inks of buds, open florets, fertile heads and frosted fruit (B5). */

import { cos, float, max, mix, select, smoothstep, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { ink } from '../../craft/gouache-shading.ts';
import { motifMask } from '../../craft/motif-ink.ts';
import { type Polar, petalDistance, polarAt } from '../../craft/organ-paint.ts';

type Scalar = Node<'float'>;
type Ink = Node<'vec3'>;

const BUD_GREEN = vec3(0.33, 0.46, 0.096);
const PEA_GUIDE = ink(0xf0d56b);
const BRACT_PAPER = ink(0xe6e0a0);
const WAX = ink(0xc3cfe4);

/** Fragment inputs of one organ. */
export interface OrganInput {
	/** Position on the unfolded organ; `+y` is the upper petal. */
	readonly at: Node<'vec2'>;
	/** `0` is a closed bud or fruit, `1` a flat floret. */
	readonly open: Scalar;
	/** `0` while flowering, `1` once the organ is a fruit. */
	readonly fruiting: Scalar;
	/** Share of ripe fruit. */
	readonly ripe: Scalar;
	/** `(petals, pointedness, softness, is pendant)`. */
	readonly shape: Node<'vec4'>;
	/** Number from `ORGANS`. */
	readonly organ: Scalar;
	readonly isPea: Node<'bool'>;
	readonly inks: Record<'flower' | 'fruit' | 'heart' | 'pale', Ink>;
}

/** Color, light tone and cut-out of an organ. */
export interface PaintedOrgan {
	readonly pigment: Ink;
	readonly crown: Scalar;
	readonly visible: Node<'bool'>;
}

/** Paints an organ in all its seasonal states. Closed organs always stay whole. */
export function paintOrgan(input: OrganInput): PaintedOrgan {
	const { at, open, fruiting, shape, organ, inks } = input;
	const polar = polarAt(at);
	const isBract = organ.greaterThan(1.5).and(organ.lessThan(2.5));
	const isBeads = organ.greaterThan(0.5).and(organ.lessThan(1.5));
	const petal = petalDistance(polar, shape.x, shape.y).toVar();
	const rim = select(isBract, polar.radius.sub(1), petal);
	const bud = mix(BUD_GREEN, inks.flower, 0.45);
	const flower = mix(bud, floretInk(input, polar, petal), smoothstep(0.1, 0.5, open));
	const body = select(isBract, bractInk(at), select(isBeads, beadInk(at, inks), flower));
	const isFruit = select(isBract, float(0), fruiting);
	const dome = smoothstep(0.1, 1.15, polar.radius).oneMinus();
	return {
		pigment: mix(body, fruitInk(input, polar.radius), isFruit),
		crown: max(dome, open).mul(0.62).add(0.3),
		visible: rim.lessThan(open.oneMinus().mul(1.2))
	};
}

/** Pale petals with an inked edge, a center line and a colored heart. */
function floretInk(
	{ at, isPea, shape, inks }: OrganInput,
	{ radius, angle }: Polar,
	petal: Scalar
): Ink {
	const { flower, pale, heart } = inks;
	const blur = petal.fwidth().max(1e-3).toVar();
	const outline = smoothstep(blur.mul(-1.5).sub(0.05), blur.negate(), petal);
	const vein = cos(angle.mul(shape.x)).mul(0.5).add(0.5).pow(14);
	const fold = vein.mul(smoothstep(0.2, 0.5, radius)).mul(smoothstep(0.6, 0.95, radius).oneMinus());
	const petals = mix(flower, pale, smoothstep(0.2, 0.9, radius).mul(0.55));
	const core = smoothstep(0.2, 0.3, radius).oneMinus();
	const floret = mix(mix(petals, heart, fold.mul(0.35)), heart, core);
	return mix(select(isPea, peaInk(at, inks), floret), heart, outline.mul(0.42));
}

/** Pea flower: a pale banner above, a yellow guide spot and a deep keel below. */
function peaInk(at: Node<'vec2'>, { flower, pale, heart }: OrganInput['inks']): Ink {
	const banner = mix(flower, pale, smoothstep(-0.1, 0.35, at.y));
	const keel = mix(banner, heart, smoothstep(-0.3, 0.02, at.y).oneMinus());
	const guide = smoothstep(0.13, 0.2, at.sub(vec2(0, 0.16)).length()).oneMinus();
	return mix(keel, PEA_GUIDE, guide.mul(0.8));
}

/** Tightly packed fertile florets printed as pale beads. */
function beadInk(at: Node<'vec2'>, { heart, pale }: OrganInput['inks']): Ink {
	return mix(heart, mix(heart, pale, 0.78), motifMask('dots', at.mul(4.8)));
}

function bractInk(at: Node<'vec2'>): Ink {
	const rib = smoothstep(0.03, 0.09, at.x.abs()).oneMinus();
	return mix(mix(BUD_GREEN, BRACT_PAPER, 0.6), BUD_GREEN, rib.mul(0.7));
}

/** Fruit from green to ripe, with a painted patch of wax bloom and a small calyx. */
function fruitInk({ at, ripe, inks }: OrganInput, radius: Scalar): Ink {
	const skin = mix(mix(BUD_GREEN, inks.pale, 0.15), inks.fruit, ripe);
	const frost = smoothstep(0.2, 0.62, at.sub(vec2(-0.24, 0.26)).length()).oneMinus();
	const waxed = mix(skin, mix(skin, WAX, 0.62), frost.mul(ripe));
	return mix(waxed, skin.mul(0.7), smoothstep(0.05, 0.09, radius).oneMinus());
}
