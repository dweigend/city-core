/** Seasonal leaves on any plant. A site gives the pose, the calendar shrinks it to its petiole. */

import { sin, smoothstep, varying, vec4 } from 'three/tsl';
import { DoubleSide, type MeshToonNodeMaterial, type Node } from 'three/webgpu';
import { applyGouache, createGouacheMaterial, viewNormal } from '../craft/gouache-shading.ts';
import { type LeafPose, leafSurface } from '../craft/leaf-silhouette.ts';
import { pixelWidth, printMotif } from '../craft/motif-ink.ts';
import { evergreenShare, seasonalFoliage } from '../craft/seasonal-foliage.ts';
import type { FloraUniforms } from '../flora-uniforms.ts';

type Scalar = Node<'float'>;
type Direction = Node<'vec3'>;

/** Angle in radians that spreads leaves evenly around a stem. */
export const GOLDEN_ANGLE = 2.39996;

/** Pose of one leaf with the values that its paint needs. */
export interface LeafSite extends LeafPose {
	/** `SPECIES_CATALOG` index. */
	readonly species: Scalar;
	/** Stable random value in [0, 1]. */
	readonly tone: Scalar;
	/** `0` in the shaded depth of the plant, `1` on its sunlit outside. */
	readonly crown: Scalar;
}

/** Material of one leaf cluster draw. The caller disposes it. */
export function createLeafMaterial(
	site: LeafSite,
	{ craft, season }: FloraUniforms
): MeshToonNodeMaterial {
	const { species, tone, petiole } = site;
	const evergreen = evergreenShare(species);
	const leaf = seasonalFoliage(season, { species, evergreen, tone, at: petiole });
	const { position, normal, at } = leafSurface(
		{ ...site, size: site.size.mul(leaf.scale) },
		species
	);
	const material = createGouacheMaterial(craft, { side: DoubleSide });
	material.positionNode = position;
	material.normalNode = viewNormal(normal);
	const paint = varying(vec4(leaf.color, site.crown));
	const width = at.z.fwidth().max(1e-3);
	applyGouache(
		material,
		craft,
		{
			pigment: printMotif(paint.rgb, veins(at.xy), craft),
			crown: paint.w.add(at.y.mul(0.28)),
			edge: at.z.mul(0.92)
		},
		{ contour: smoothstep(width.mul(-1.4), 0, at.z.sub(1)), hatch: 0.25 }
	);
	return material;
}

/** Orthonormal leaf axes. `upper` is the preferred direction of the upper side. */
export function orientLeaf(
	rawAxis: Direction,
	upper: Direction
): Pick<LeafPose, 'axis' | 'across' | 'face'> {
	const axis = rawAxis.normalize().toVar();
	const rawAcross = axis.cross(upper);
	const across = rawAcross.div(rawAcross.length().max(1e-3)).toVar();
	return { axis, across, face: across.cross(axis).normalize().toVar() };
}

/** Stable random value in [0, 1] of one leaf. */
export function leafTone(leaf: Scalar, phase: Scalar): Scalar {
	return sin(leaf.mul(12.9898).add(phase.mul(78.233)))
		.mul(43758.5453)
		.fract()
		.toVar();
}

/** Alternates between `-1` and `1` from leaf to leaf. */
export function leafSide(leaf: Scalar): Scalar {
	return leaf.mod(2).mul(2).sub(1);
}

/** Pale midrib and side veins that fade before they alias. */
function veins(at: Node<'vec2'>): Scalar {
	const across = at.x.abs();
	const lane = at.y.sub(across.mul(0.7)).mul(5.5);
	const visible = smoothstep(0.1, 0.35, pixelWidth(at.mul(5.5))).oneMinus();
	const lateral = smoothstep(0.38, 0.46, lane.fract().sub(0.5).abs()).mul(0.55);
	return smoothstep(0.025, 0.06, across).oneMinus().max(lateral).mul(visible);
}
