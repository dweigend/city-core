/** Arching fern fronds and seeding grasses in wall joints, bent by `PioneerWindSim` (A5, A8). */

import {
	attribute,
	cos,
	float,
	floor,
	instanceIndex,
	mix,
	mod,
	positionGeometry,
	select,
	sin,
	smoothstep,
	step,
	varying,
	vec3,
	vec4
} from 'three/tsl';
import { DoubleSide, type MeshToonNodeMaterial, type Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import {
	applyGouache,
	createGouacheMaterial,
	ink,
	viewNormal
} from '../../craft/gouache-shading.ts';
import { fernFrond, grassPlume } from '../../craft/organ-paint.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';
import { pioneerNodes } from './pioneer-site.ts';

type Scalar = Node<'float'>;
type Direction = Node<'vec3'>;

const { pigments } = SPECIES_CATALOG.fugengras;
const SPRING = ink(pigments.springHex);
const SUMMER = ink(pigments.summerHex);
const FLOWER = ink(pigments.flowerHex);
const MIDRIB = ink(0x174a48);
const UP = vec3(0, 1, 0);
/** Half widths as a share of the tuft length. */
const HALF_WIDTH = { grass: 0.036, plume: 0.05, fern: 0.18 } as const;
const MIN_BLADES = 5;
const PINNA_PAIRS = 10;

/** Material of all tufts. `motion` holds one row per tuft. The caller disposes it. */
export function createTuftMaterial(
	rows: InstanceRows,
	motion: InstanceRows,
	{ craft, growth }: FloraUniforms
): MeshToonNodeMaterial {
	const { root, second, third, life, maturity } = pioneerNodes(rows, growth.pioneers);
	const frame = { direction: second.xyz, axisA: third.xyz, axisB: second.xyz.cross(third.xyz) };
	const blade = attribute<'vec4'>('blade', 'vec4');
	const angle = blade.x.add(life.w.mul(Math.PI * 2)).toVar();
	const radial = frame.axisA
		.mul(cos(angle))
		.add(frame.axisB.mul(sin(angle)))
		.toVar();
	const tangent = frame.direction.cross(radial).toVar();
	const isVisible = step(blade.w, floor(life.w.mul(3)).add(MIN_BLADES - 0.5));
	const length = root.w.mul(maturity).toVar();
	// `reach` runs along the shared tuft axis, so short blades bend like the lower part of it.
	const reach = positionGeometry.y.mul(blade.y).mul(isVisible).toVar();
	const isPlume = mod(blade.w, 2).mul(life.y.oneMinus()).toVar();
	const side = positionGeometry.x.mul(halfWidth(life.y, isPlume)).mul(isVisible);
	const spine = frame.direction
		.mul(reach)
		.add(radial.mul(second.w.mul(blade.z).mul(reach.pow(1.6))))
		.sub(UP.mul(third.w.mul(reach.mul(reach))))
		.add(tangent.mul(side));
	// Young tufts bend in proportion to their size, which keeps them clear of the wall as well.
	const bend = motion.read(instanceIndex).xy.mul(maturity).toVar();
	const material = createGouacheMaterial(craft, { side: DoubleSide });
	material.positionNode = root.xyz.add(spine.mul(length)).add(deflect(bend, reach, length, frame));
	const normal = frame.direction.add(UP.mul(0.7)).add(radial.mul(0.35));
	material.normalNode = viewNormal(normal.add(tangent.mul(positionGeometry.x.mul(0.45))));
	const look = varying(vec4(life.y, isPlume, blade.w, life.w));
	const { visible, pigment, along } = paintBlade(look);
	material.maskNode = visible;
	applyGouache(material, craft, { pigment, crown: smoothstep(0, 0.6, along).mul(0.6).add(0.28) });
	return material;
}

/** Quadratic deflection that keeps the root fixed and foreshortens along the axis. */
function deflect(
	bend: Node<'vec2'>,
	reach: Scalar,
	length: Scalar,
	{ direction, axisA, axisB }: Record<'direction' | 'axisA' | 'axisB', Direction>
): Direction {
	const sideways = axisA.mul(bend.x).add(axisB.mul(bend.y)).mul(reach.mul(reach));
	const shortening = bend.dot(bend).mul(0.5).mul(reach.pow(3)).div(length.max(0.08));
	return sideways.sub(direction.mul(shortening));
}

/** Tapering leaf blades; plumes and fronds stay wide because the paint cuts their outline. */
function halfWidth(isFern: Scalar, isPlume: Scalar): Scalar {
	const leaf = positionGeometry.y.pow(1.8).oneMinus().mul(HALF_WIDTH.grass);
	return mix(mix(leaf, float(HALF_WIDTH.plume), isPlume), float(HALF_WIDTH.fern), isFern);
}

/** Cut-out and color of a fern frond, a grass plume or a plain blade. */
function paintBlade({ x: fern, y: plume, z: order, w: phase }: Node<'vec4'>) {
	const at = varying(positionGeometry.xy);
	const { x: across, y: along } = at;
	const isFern = fern.greaterThan(0.5);
	const isPlume = plume.greaterThan(0.5);
	const frond = fernFrond(across, along, PINNA_PAIRS);
	const culm = grassPlume(across, along);
	const young = smoothstep(0.3, 0.7, order.mul(0.37).add(phase).fract()).toVar();
	const fernInk = mix(SUMMER, SPRING, young.mul(0.75).add(along.mul(0.2)));
	const leafInk = mix(SUMMER, FLOWER, smoothstep(0.25, 1.1, along));
	const headInk = mix(FLOWER, ink(pigments.autumnHex), young);
	const culmInk = mix(SPRING, headInk, smoothstep(0.25, 0.6, along));
	const plumeInk = mix(culmInk, ink(pigments.fruitHex), culm.rib.mul(step(0.55, along)));
	const grassInk = select(isPlume, plumeInk, leafInk);
	return {
		along,
		visible: select(isFern, frond.visible, isPlume.not().or(culm.visible)),
		pigment: select(isFern, mix(fernInk, MIDRIB, frond.rib.mul(0.75)), grassInk)
	};
}
