/** Industrial facade shading for the baked hull, members and opaque or clear glazing streams. */

import { attribute, Fn, float, fwidth, If, mix, property, uniform, uv, vec3 } from 'three/tsl';
import { FrontSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import { CLADDING_KINDS, grammars, MaterialRole as Role } from '../../sim/grammars/index.ts';
import {
	INDUSTRIAL_FINISH as Finish,
	INDUSTRIAL_TONE as Tone
} from '../../sim/grammars/industrial/industrial-surfaces.ts';
import { hashSeed } from '../../sim/seeded-random.ts';
import { type FacadeShading, INSTANCE_TONE } from './facade-shading.ts';
import { claddingFactor, distantReflectance, groundShade, seam } from './facade-surface.ts';
import { DistantWall } from './industrial-distant.ts';
import {
	clearGlass,
	doorTone,
	facetNormal,
	parallaxGlass,
	slatShade,
	slattedDoor
} from './industrial-glass.ts';
import { IndustrialPalette } from './industrial-palettes.ts';

type Scalar = Node<'float'>;
type Albedo = Node<'vec3'>;
type PaletteLookup = IndustrialPalette['lookup'];

/** Role followed by tone/finish, pane size/shape or distant bay/storey sizes and counts. */
const meta = attribute<'vec4'>('matMeta', 'vec4');

/**
 * Metalness of painted steel. The stage lights metal without reflections, so every higher value
 * only darkens steel and drifts away from the matte distant material.
 */
const SHEEN = 0.12;

/** Owns the industrial materials and the live cladding, palette, distant wall and seed uniforms (A8). */
export class IndustrialShading implements FacadeShading {
	readonly opaque: MeshStandardNodeMaterial;
	readonly glass: MeshStandardNodeMaterial;
	readonly distant?: MeshStandardNodeMaterial;
	private readonly palette = new IndustrialPalette();
	private readonly wall = new DistantWall();
	private readonly claddingIndex = uniform(0);
	private readonly detailSeed = uniform(0);
	private readonly reflectance = uniform(1);
	private disposed = false;

	/** Creates the material pair; instanced draws use the opaque material for every pane. */
	constructor(instanced: boolean) {
		const palette = this.palette.lookup;
		const tone = instanced ? attribute<'float'>(INSTANCE_TONE, 'float') : float(-1);
		this.opaque = opaqueMaterial(palette, this.claddingIndex, this.detailSeed, tone);
		if (instanced) {
			const { wall, reflectance, detailSeed } = this;
			this.distant = distantMaterial(wall, palette, reflectance, detailSeed, tone);
		}
		this.glass = instanced ? this.opaque : clearGlass(meta, palette('glass'), palette('frame'));
	}

	/** Validates the authored appearance and writes uniforms without touching geometry. */
	setValues(params: EnvelopeAttributes, seed = 0): void {
		const appearance = grammars.industrial.extract(params);
		this.palette.set(appearance.palette);
		this.wall.set(appearance);
		this.reflectance.value = distantReflectance[appearance.cladding];
		this.claddingIndex.value = CLADDING_KINDS.indexOf(appearance.cladding);
		this.detailSeed.value = hashSeed(seed, 'industrial', 'surface') & 0xff;
	}

	/** Industrial shading has no frame-cadence style overrides. */
	track(): void {}

	/** Releases each material once, including when both streams share it. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.opaque.dispose();
		this.distant?.dispose();
		if (this.glass !== this.opaque) this.glass.dispose();
	}
}

function isCode(value: Scalar, code: number): Node<'bool'> {
	return value.sub(code).abs().lessThan(0.5);
}

function opaqueMaterial(palette: PaletteLookup, cladding: Scalar, seed: Scalar, tone: Scalar) {
	const material = new MeshStandardNodeMaterial({ side: FrontSide });
	const { emission, roughness, metalness } = surfaceChannels(material);
	material.colorNode = Fn(({ material }) => {
		// Three.js also requests colorNode.a while casting. All of this stream is opaque.
		if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
		const detail = seed.add(tone.max(0).mul(255).floor()).toVar();
		const brightness = tone.greaterThanEqual(0).select(mix(0.86, 1.14, tone), float(1));
		const pixel = fwidth(uv()).toVar();
		const facet = facetNormal().toVar();
		const albedo = property('vec3');
		emission.assign(vec3(0));
		roughness.assign(0.86);
		metalness.assign(0);
		If(isCode(meta.x, Role.glass), () => {
			const pane = parallaxGlass(meta, detail, palette('glass'), palette('frame'), pixel, facet);
			albedo.assign(pane.color);
			emission.assign(pane.emission);
			roughness.assign(pane.roughness);
			metalness.assign(pane.metalness);
		})
			.ElseIf(isCode(meta.x, Role.door), () => {
				const leaf = doorTone(palette(Tone.metal), palette(Tone.trim));
				albedo.assign(slattedDoor(meta, leaf, palette('frame'), pixel));
				roughness.assign(0.58);
				metalness.assign(SHEEN);
			})
			.Else(() => {
				albedo.assign(hull(pixel, cladding, detail, palette, roughness, metalness));
			});
		return albedo.mul(brightness);
	})();
	return material;
}

/** All branches write the same physical channels before standard lighting runs. */
function surfaceChannels(material: MeshStandardNodeMaterial) {
	const emission = property('vec3');
	const roughness = property('float');
	const metalness = property('float');
	material.emissiveNode = emission;
	material.roughnessNode = roughness;
	material.metalnessNode = metalness;
	return { emission, roughness, metalness };
}

function hull(
	pixel: Node<'vec2'>,
	cladding: Scalar,
	seed: Scalar,
	palette: PaletteLookup,
	roughness: Scalar,
	metalness: Scalar
): Albedo {
	const base = palette(meta.y.add(0.5)).toVar();
	const shade = float(1).toVar();
	If(isCode(meta.z, Finish.cladding), () => {
		shade.assign(claddingFactor(uv(), pixel, cladding, seed).mul(groundShade()));
	})
		.ElseIf(isCode(meta.z, Finish.roof), () => {
			shade.assign(seam(uv().x, pixel.x, 0.8, 0.04).mul(-0.1).add(1));
			roughness.assign(0.68);
		})
		.ElseIf(isCode(meta.z, Finish.interior), () => {
			shade.assign(0.42);
		})
		.ElseIf(isCode(meta.z, Finish.steel), () => {
			roughness.assign(0.45);
			metalness.assign(SHEEN);
		})
		.ElseIf(isCode(meta.z, Finish.pipe), () => {
			roughness.assign(0.42);
			metalness.assign(SHEEN);
		})
		.ElseIf(isCode(meta.z, Finish.louver), () => {
			shade.assign(slatShade(uv().y, pixel.y, 1 / 14, 0.7).mul(0.75));
		});
	return base.mul(shade);
}

function distantMaterial(
	wall: DistantWall,
	palette: PaletteLookup,
	cladding: Scalar,
	seed: Scalar,
	tone: Scalar
) {
	const material = new MeshStandardNodeMaterial({ roughness: 0.86 });
	material.colorNode = Fn(() => {
		const detail = seed.add(tone.max(0).mul(255).floor()).toVar();
		const brightness = tone.greaterThanEqual(0).select(mix(0.86, 1.14, tone), float(1));
		const pixel = fwidth(uv()).toVar();
		const albedo = property('vec3');
		If(isCode(meta.x, Role.distant), () => {
			albedo.assign(wall.color({ meta, cells: uv(), pixel, palette, cladding, seed: detail }));
		}).Else(() => {
			// Drums keep the mean tone of their unresolved cladding.
			const clad = isCode(meta.z, Finish.cladding).select(cladding.mul(groundShade()), float(1));
			albedo.assign(palette(meta.y.add(0.5)).mul(clad));
		});
		return albedo.mul(brightness);
	})();
	return material;
}
