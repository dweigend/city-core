/** Ridged brown bark, or white paper bark with dark lenticels on birches (A5, A8). */

import {
	cos,
	float,
	mix,
	mx_noise_float,
	positionGeometry,
	select,
	sin,
	smoothstep,
	varying,
	vec2,
	vec4
} from 'three/tsl';
import type { MeshToonNodeMaterial, Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import { pixelWidth } from '../../craft/motif-ink.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import { createWoodMaterial, tubeShare, WOOD } from '../wood-material.ts';
import { type BranchRows, drawnBranch, sampleBranch } from './branch-sample.ts';

type Scalar = Node<'float'>;

/** Bark coordinates of one fragment. */
interface BarkPoint {
	/** Angle around the branch in radians. */
	readonly around: Scalar;
	/** Distance from the base in meters. */
	readonly height: Scalar;
	readonly depth: Scalar;
	readonly phase: Scalar;
}

/** Material of all branches on a tube template. The caller disposes it. */
export function createBarkMaterial(
	rows: BranchRows,
	{ craft, growth }: FloraUniforms
): MeshToonNodeMaterial {
	const share = tubeShare();
	const { branch, species } = drawnBranch();
	const frame = sampleBranch(rows, growth.trees, branch, share);
	// Twigs tuck under the crown pads as the look gets more graphic.
	const isTwig = frame.depth.greaterThan(1.5);
	const trim = select(isTwig, mix(float(1), float(0.32), craft.abstraction), float(1));
	const isBorn = select(frame.localGrowth.greaterThan(0.005), float(1), float(0));
	const isBirch = species.sub(SPECIES_CATALOG.birke.index).abs().lessThan(0.5);
	const flat = varying(vec4(frame.depth, frame.phase, select(isBirch, float(1), float(0)), 0));
	const at = varying(vec2(positionGeometry.x.mul(Math.PI * 2), share.mul(frame.length)));
	const point = { around: at.x, height: at.y, depth: flat.x, phase: flat.y };
	const pigment = mix(ridgedBark(point), paperBark(point), flat.z);
	return createWoodMaterial(
		craft,
		{ ...frame, radius: frame.radius.mul(trim).mul(isBorn) },
		pigment
	);
}

function ridgedBark({ around, height, depth }: BarkPoint): Node<'vec3'> {
	const ridges = mx_noise_float(vec2(cos(around).mul(3), height.mul(1.6)))
		.mul(0.24)
		.add(1);
	return mix(WOOD.bark, WOOD.twig, depth.mul(0.5)).mul(ridges);
}

/** White trunks and limbs with dark bands and a dark root collar. Birch twigs are brown. */
function paperBark({ around, height, depth, phase }: BarkPoint): Node<'vec3'> {
	const at = vec2(sin(around).mul(1.6).add(phase.mul(17)), height.mul(7.5)).toVar();
	const visible = smoothstep(0.3, 0.9, pixelWidth(at)).oneMinus();
	const bands = smoothstep(0.2, 0.34, mx_noise_float(at)).mul(visible);
	const collar = smoothstep(0.1, 0.45, height).oneMinus().mul(0.75);
	const white = mix(WOOD.paperBark, WOOD.lenticel, bands.max(collar));
	return select(depth.greaterThan(1.5), mix(WOOD.twig, WOOD.lenticel, 0.35), white);
}
