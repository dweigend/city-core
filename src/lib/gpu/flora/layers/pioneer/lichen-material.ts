/** Scalloped lichen rosettes in a golden, a chartreuse and a concentric sage morph (A8, B5). */

import { float, floor, mix, positionGeometry, select, smoothstep, varying } from 'three/tsl';
import type { MeshToonNodeMaterial, Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import type { CraftUniforms } from '../../craft/craft-style.ts';
import {
	applyGouache,
	createGouacheMaterial,
	ink,
	viewNormal
} from '../../craft/gouache-shading.ts';
import { motifMask, printMotif } from '../../craft/motif-ink.ts';
import { type Polar, paintRosette, polarAt, scallop } from '../../craft/organ-paint.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';
import { pioneerNodes } from './pioneer-site.ts';

const { springHex, summerHex, winterHex } = SPECIES_CATALOG.krustenflechte.pigments;
/** Inks of the three morphs: golden, chartreuse, sage. */
const PETALS = [summerHex, springHex, winterHex] as const;
const HEARTS = [0xc07a22, 0x93b23c, 0x879a7c] as const;
const OUTLINES = [0x8d5320, 0x2a5d55, 0x6b7f69] as const;
/** Rim height as a share of the radius, and outward tilt of the cup. */
const RELIEF = 0.11;
const RIM_TILT = 0.5;

/** Material of all lichens. The caller disposes it. */
export function createLichenMaterial(
	rows: InstanceRows,
	{ craft, growth }: FloraUniforms
): MeshToonNodeMaterial {
	const { root, second, third, life, maturity } = pioneerNodes(rows, growth.pioneers);
	const [axisU, axisW] = [second.xyz, third.xyz];
	const axisV = axisW.cross(axisU).toVar();
	const radius = root.w.mul(maturity).toVar();
	const local = positionGeometry;
	const material = createGouacheMaterial(craft);
	material.positionNode = root.xyz
		.add(axisU.mul(local.x.mul(radius)))
		.add(axisV.mul(local.y.mul(radius)))
		.add(axisW.mul(local.z.mul(radius).mul(RELIEF)));
	// The hollow faces inward and the cup outward, like a shallow saucer.
	const tilt = local.xy.mul(smoothstep(0.2, 1, local.xy.length()).mul(-RIM_TILT));
	material.normalNode = viewNormal(axisW.add(axisU.mul(tilt.x)).add(axisV.mul(tilt.y)));
	const surface = varying(local.xy);
	const at = polarAt(surface);
	const phase = varying(life.w).toVar();
	const morph = floor(phase.mul(2.999)).toVar();
	const isSage = morph.greaterThan(1.5);
	const rim = {
		lobes: select(isSage, float(7), floor(varying(second.w).add(0.5))).toVar(),
		notch: select(isSage, float(0.08), float(0.2)).toVar(),
		turn: phase.mul(Math.PI * 2).toVar()
	};
	material.maskNode = at.radius.lessThan(scallop(at.angle, rim));
	const petal = paintRosette(at, rim, {
		petal: morphInk(PETALS, morph),
		heart: morphInk(HEARTS, morph),
		outline: morphInk(OUTLINES, morph)
	});
	applyGouache(material, craft, {
		pigment: printThallus(petal, { at, surface, isSage }, craft),
		crown: smoothstep(0.1, 0.95, at.radius).mul(0.45).add(0.42)
	});
	return material;
}

interface Thallus {
	readonly at: Polar;
	readonly surface: Node<'vec2'>;
	readonly isSage: Node<'bool'>;
}

/** Growth rings on the sage morph, stippling on the others, and dark spore cups in the center. */
function printThallus(
	petal: Node<'vec3'>,
	{ at, surface, isSage }: Thallus,
	craft: CraftUniforms
): Node<'vec3'> {
	const rings = motifMask('rings', surface.mul(5));
	const print = select(isSage, rings, motifMask('dots', surface.mul(8)));
	const printed = printMotif(petal, print, craft);
	const cups = motifMask('dots', surface.mul(4.6)).mul(smoothstep(0.3, 0.42, at.radius).oneMinus());
	return mix(printed, printed.mul(0.55), cups.mul(0.7));
}

function morphInk(
	[golden, chartreuse, sage]: readonly [number, number, number],
	morph: Node<'float'>
): Node<'vec3'> {
	const lively = select(morph.lessThan(0.5), ink(golden), ink(chartreuse));
	return select(morph.greaterThan(1.5), ink(sage), lively);
}
