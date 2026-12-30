/**
 * Painted silhouettes and inner drawing of small organs: scalloped rosettes, petals, fern fronds
 * and grass plumes. They carry the detail that low triangle budgets cannot (B5).
 */

import { abs, atan, cos, float, fract, max, mix, select, sin, smoothstep } from 'three/tsl';
import type { Node } from 'three/webgpu';

type Scalar = Node<'float'>;

/** Outer radii of the overlapping rosette layers, from the rim inward. */
const LAYERS = [1, 0.7, 0.44, 0.22] as const;
const LAYER_TWIST = 0.9;
const OUTLINE_WIDTH = 0.09;
const SPIKELETS = 17;

/** Position around an organ center. */
export interface Polar {
	readonly radius: Scalar;
	/** Angle in radians, zero at the center itself. */
	readonly angle: Scalar;
}

/** Outline of a rosette. */
export interface ScallopRim {
	/** Integer number of scallops. */
	readonly lobes: Scalar;
	/** Notch depth between two scallops as a share of the radius. */
	readonly notch: Scalar;
	/** Turn in radians. */
	readonly turn: Scalar;
}

/** Inks of one rosette layer from its center to its rim. */
export interface RosetteInks {
	readonly heart: Node<'vec3'>;
	readonly petal: Node<'vec3'>;
	readonly outline: Node<'vec3'>;
}

/** Cut-out and inner drawing of a leaf ribbon. */
export interface BladePaint {
	readonly visible: Node<'bool'>;
	/** `1` on the midrib or stem. */
	readonly rib: Scalar;
}

/** Polar coordinates that stay defined at the center, where `atan(0, 0)` is not. */
export function polarAt(at: Node<'vec2'>): Polar {
	const radius = at.length().toVar();
	const angle = atan(at.y, select(radius.greaterThan(1e-4), at.x, float(1))).toVar();
	return { radius, angle };
}

/** Rim distance in units of the radius, at most `1`, with round lobes and sharp notches. */
export function scallop(angle: Scalar, { lobes, notch, turn }: ScallopRim): Scalar {
	const crest = abs(cos(angle.mul(lobes).mul(0.5).add(turn)))
		.max(1e-4)
		.pow(0.55);
	return notch.oneMinus().add(crest.mul(notch));
}

/** Layered rosette color. Every layer has an outline, a pale lifted rim and a dark throat. */
export function paintRosette(at: Polar, rim: ScallopRim, inks: RosetteInks): Node<'vec3'> {
	const blur = at.radius.fwidth().max(1e-3).toVar();
	let painted = inks.petal;
	for (const [i, radius] of LAYERS.entries()) {
		const turn = rim.turn.add(i * LAYER_TWIST);
		const reach = scallop(at.angle, { ...rim, turn }).mul(radius);
		const inward = reach.sub(at.radius).toVar();
		const throat = smoothstep(0.2, 0.9, at.radius.div(reach.max(1e-3)));
		const line = inward.sub(OUTLINE_WIDTH * radius ** 0.5);
		const outlined = smoothstep(blur.negate(), blur, line).oneMinus();
		const layer = mix(mix(inks.heart, inks.petal, throat), inks.outline, outlined.mul(0.75));
		painted = i === 0 ? layer : mix(painted, layer, smoothstep(blur.negate(), blur, inward));
	}
	return painted;
}

/** Signed distance to a flower rim in units of its radius, negative inside a petal. */
export function petalDistance(at: Polar, petals: Scalar, roundness: Scalar): Scalar {
	const crest = abs(cos(at.angle.mul(petals).mul(0.5)))
		.max(1e-4)
		.pow(roundness);
	return at.radius.sub(crest.mul(0.72).add(0.28));
}

/** Fern frond with tapering, forward-swept pinnae; `across` in [-1, 1], `along` in [0, 1]. */
export function fernFrond(across: Scalar, along: Scalar, pairs: number): BladePaint {
	const outline = smoothstep(0.02, 0.32, along).mul(along.oneMinus().max(1e-4).pow(0.62));
	const reach = abs(across).div(outline.max(0.02)).toVar();
	const lane = abs(fract(along.mul(pairs).sub(abs(across).mul(1.5))).sub(0.5));
	const pinna = reach.oneMinus().max(0).sqrt().mul(0.43);
	const isPinna = reach.lessThan(1).and(lane.lessThan(pinna.add(closedGaps(along, pairs))));
	const rib = smoothstep(0.05, 0.11, abs(across)).oneMinus();
	return { visible: isPinna.or(abs(across).lessThan(0.09)), rib };
}

/** Grass culm whose upper third carries a loose seed head of alternating spikelets. */
export function grassPlume(across: Scalar, along: Scalar): BladePaint {
	const head = smoothstep(0.56, 0.66, along).mul(sin(along.sub(0.56).mul(7.1)).max(0));
	const side = select(across.greaterThan(0), float(0.5), float(0));
	const lane = abs(fract(along.mul(SPIKELETS).sub(abs(across).mul(1.1)).add(side)).sub(0.5));
	const reach = abs(across).div(head.mul(0.85).max(0.02));
	const width = reach.oneMinus().max(0).mul(0.2).add(0.24).add(closedGaps(along, SPIKELETS));
	const isSpikelet = reach.lessThan(1).and(lane.lessThan(width));
	const isCulm = abs(across).lessThan(max(along.oneMinus().mul(0.12), 0.05));
	return { visible: isSpikelet.or(isCulm), rib: select(isCulm, float(1), float(0)) };
}

/** Widens cut-outs until they merge before a repeat shrinks to a few pixels and flickers. */
function closedGaps(along: Scalar, repeats: number): Scalar {
	return smoothstep(0.2, 0.55, along.fwidth().mul(repeats)).mul(0.5);
}
