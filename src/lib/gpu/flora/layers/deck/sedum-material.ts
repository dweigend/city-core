/** Sedum rosettes with cool hearts and blushing tips in teal, coral and lime (A5, A8). */

import {
	attribute,
	cos,
	float,
	instanceIndex,
	mix,
	normalGeometry,
	positionGeometry,
	sin,
	smoothstep,
	varying,
	vec3,
	vec4
} from 'three/tsl';
import type { MeshToonNodeMaterial, Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import {
	applyGouache,
	createGouacheMaterial,
	ink,
	viewNormal
} from '../../craft/gouache-shading.ts';
import { seasonalFoliage } from '../../craft/seasonal-foliage.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';

const TEAL = ink(0x5fa79a);
const CORAL = ink(0xcf6f62);
const LIME = ink(0xb3c25a);
const TIP = ink(0xf0b9a0);
const COOL_HEART = vec3(0.5, 0.62, 0.72);

/** Pose of a sedum mat, which its blossoms share. */
export interface CushionPose {
	/** Places a point of the unit mat in the world. */
	place(local: Node<'vec3'>): Node<'vec3'>;
	/** Turns a direction of the unit mat into the world. */
	turn(direction: Node<'vec3'>): Node<'vec3'>;
	readonly growth: Node<'float'>;
}

/** Reads the pose of one mat. `bend` is its row of the elastic motion. */
export function cushionPose(
	cushions: InstanceRows,
	index: Node<'uint'>,
	bend: Node<'vec4'>,
	deckGrowth: Node<'float'>
): CushionPose {
	const root = cushions.read(index).toVar();
	const form = cushions.read(index, 1).toVar();
	const growth = smoothstep(0, 0.65, deckGrowth).toVar();
	const [c, s] = [cos(form.z).toVar(), sin(form.z).toVar()];
	const squash = bend.z.mul(bend.z).mul(0.12).oneMinus();
	const turn = (local: Node<'vec3'>): Node<'vec3'> =>
		vec3(local.x.mul(c).sub(local.z.mul(s)), local.y, local.x.mul(s).add(local.z.mul(c)));
	return {
		growth,
		turn,
		place(local) {
			// The radii belong to the world axes, the turn only varies the rosettes inside them.
			const size = vec3(form.x, root.w.mul(squash), form.y).mul(growth);
			const shear = local.y.max(0).pow(1.4);
			return root.xyz.add(turn(local).mul(size)).add(vec3(bend.x, 0, bend.y).mul(shear));
		}
	};
}

/** Material of all mats on the `createSedumGeometry` template. The caller disposes it. */
export function createSedumMaterial(
	cushions: InstanceRows,
	bend: Node<'vec4'>,
	{ craft, season, growth }: FloraUniforms
): MeshToonNodeMaterial {
	const pose = cushionPose(cushions, instanceIndex, bend, growth.decks);
	const rosette = attribute<'vec2'>('rosette', 'vec2');
	const shift = instanceIndex.toFloat().mul(0.618).fract().toVar();
	const tone = rosette.y.mul(0.45).add(shift.mul(0.75)).fract().toVar();
	const { index, evergreen } = SPECIES_CATALOG.sedum;
	const leaf = seasonalFoliage(season, {
		species: float(index),
		evergreen: float(evergreen),
		tone,
		at: vec3(shift.mul(40), 0, 0)
	});
	const warm = mix(CORAL, LIME, smoothstep(0.78, 0.8, tone));
	const variety = mix(TEAL, warm, smoothstep(0.52, 0.54, tone));
	const paint = varying(vec4(mix(leaf.color, variety, 0.62), rosette.x));
	const reach = paint.w;
	const cooled = paint.rgb.mul(mix(COOL_HEART, vec3(1), smoothstep(0.08, 0.6, reach)));
	const normal = pose.turn(normalGeometry).sub(vec3(bend.x, 0, bend.y).mul(0.35));
	const material = createGouacheMaterial(craft);
	material.positionNode = pose.place(positionGeometry);
	material.normalNode = viewNormal(normal);
	applyGouache(
		material,
		craft,
		{
			pigment: mix(cooled, TIP, smoothstep(0.7, 1, reach).mul(0.5)),
			crown: reach.mul(0.45).add(varying(positionGeometry.y).mul(0.7)).add(0.12),
			edge: reach.mul(0.9)
		},
		{ contour: smoothstep(0.84, 0.95, reach).mul(0.7), hatch: 0.3 }
	);
	return material;
}
