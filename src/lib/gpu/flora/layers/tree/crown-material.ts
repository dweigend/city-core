/** Sculpted gouache crowns that ride the branches and shrink with the leaf fall (A5, A8). */

import {
	attribute,
	cameraPosition,
	cameraViewMatrix,
	cos,
	float,
	mix,
	mx_noise_float,
	normalGeometry,
	positionGeometry,
	positionWorld,
	select,
	sin,
	smoothstep,
	varying,
	vec3,
	vec4
} from 'three/tsl';
import type { MeshToonNodeMaterial, Node } from 'three/webgpu';
import { applyGouache, createGouacheMaterial } from '../../craft/gouache-shading.ts';
import { type Motif, motifMask, printMotif } from '../../craft/motif-ink.ts';
import { seasonalFoliage } from '../../craft/seasonal-foliage.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import { type BranchRows, drawnBranch, sampleBranch } from './branch-sample.ts';

type Direction = Node<'vec3'>;

/** Height of the branch end inside the crown geometry, in crown radii. */
const HEART = 0.4;

/** Material of crown pads with one printed motif. The caller disposes it. */
export function createCrownMaterial(
	rows: BranchRows,
	uniforms: FloraUniforms,
	motif: Motif
): MeshToonNodeMaterial {
	const { craft, season } = uniforms;
	const { species, frame, radius, turn, mass } = placeCrown(rows, uniforms);
	const lobe = attribute<'vec4'>('lobe', 'vec4');
	const tone = lobe.w.mul(0.62).add(frame.phase.mul(0.38)).fract().toVar();
	const leaf = seasonalFoliage(season, { species, evergreen: float(0), tone, at: frame.pos });
	const material = createGouacheMaterial(craft);
	const local = positionGeometry.sub(vec3(0, HEART, 0));
	material.positionNode = frame.pos.add(turn(local).mul(radius).mul(leaf.scale));
	const facet = turn(normalGeometry).toVar();
	// Mixing in the direction from the trunk lights a crown as one mass instead of single balls.
	const normal = varying(facet.mul(0.75).add(mass)).normalize();
	material.normalNode = normal.transformDirection(cameraViewMatrix);
	const coords = varying(lobe.xyw);
	material.maskNode = frayedRim(normal, coords);
	const at = coords.xy.mul(mix(5.4, 3.6, craft.abstraction)).add(coords.z.mul(9));
	const paint = varying(vec4(leaf.color, lobe.z.mul(0.5).add(facet.y.mul(0.36)).add(0.14)));
	const boldness = craft.abstraction.mul(0.6).add(0.4);
	const pigment = printMotif(paint.rgb, motifMask(motif, at), {
		abstraction: boldness,
		riso: craft.riso
	});
	applyGouache(material, craft, { pigment, crown: paint.w }, { isRound: true, hatch: 0.7 });
	return material;
}

/** Leaves instead of a smooth ball edge: the silhouette breaks open along a leaf-sized noise. */
function frayedRim(normal: Direction, coords: Direction): Node<'bool'> {
	const facing = normal.dot(cameraPosition.sub(positionWorld).normalize()).abs();
	const fray = mx_noise_float(coords.mul(vec3(9, 9, 31)))
		.mul(0.5)
		.add(0.26);
	return facing.greaterThan(fray);
}

/** Crown at the end of a limb or twig, turned at random around a slightly leaning up axis. */
function placeCrown(rows: BranchRows, { craft, growth }: FloraUniforms) {
	const { branch, species } = drawnBranch();
	const isTwig = rows.meta.read(branch).w.greaterThan(1.5);
	const share = select(isTwig, float(0.78), float(0.95));
	const frame = sampleBranch(rows, growth.trees, branch, share);
	const size = mix(float(0.78), float(1.12), craft.abstraction.smoothstep(0, 0.6));
	const radius = frame.padRadius.mul(size).mul(smoothstep(0.2, 0.95, frame.localGrowth));
	const up = vec3(frame.dir.x.mul(0.22), 1, frame.dir.z.mul(0.22)).normalize().toVar();
	const right = up
		.cross(vec3(0, 0, 1))
		.normalize()
		.toVar();
	const forward = right.cross(up).toVar();
	const angle = frame.phase.mul(Math.PI * 2).toVar();
	const [c, s] = [cos(angle).toVar(), sin(angle).toVar()];
	// A pure rotation keeps outward normals outward.
	const turn = (local: Direction): Direction =>
		right
			.mul(local.x.mul(c).add(local.z.mul(s)))
			.add(up.mul(local.y))
			.add(forward.mul(local.z.mul(c).sub(local.x.mul(s))));
	const lean = vec3(frame.dir.x, frame.dir.y.mul(0.4).add(0.25), frame.dir.z);
	return { species, frame, radius: radius.toVar(), turn, mass: lean.normalize().mul(0.6) };
}
