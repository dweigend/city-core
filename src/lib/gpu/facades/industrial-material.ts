/** Industrial facade shading for the baked hull, members and opaque or clear glazing streams. */

import { attribute, Fn, float, fwidth, If, mix, property, uniform, uv, vec3 } from 'three/tsl';
import { FrontSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import { CLADDING_KINDS, grammars, MaterialRole as Role } from '../../sim/grammars/index.ts';
import { Finish, type FinishName } from '../../sim/grammars/industrial/industrial-mesh.ts';
import { hashSeed } from '../../sim/seeded-random.ts';
import { type FacadeShading, INSTANCE_TONE } from './facade-shading.ts';
import { claddingFactor, distantReflectance, groundShade, seam } from './facade-surface.ts';
import { DistantWall } from './industrial-distant.ts';
import * as glazing from './industrial-glass.ts';
import { IndustrialPalette } from './industrial-palettes.ts';

const { meta } = glazing;

/** Assignable shader properties by name. */
type Channels = Readonly<Record<string, Node<'vec3'> | Node<'float'>>>;

/** Metalness of painted steel. More only darkens it, because the stage has no reflections. */
const SHEEN = 0.12;

/** Owns the industrial materials and their live cladding, palette, wall and seed uniforms (A8). */
export class IndustrialShading implements FacadeShading {
	readonly opaque: MeshStandardNodeMaterial;
	readonly glass: MeshStandardNodeMaterial;
	readonly distant?: MeshStandardNodeMaterial;
	private readonly palette = new IndustrialPalette();
	private readonly wall = new DistantWall();
	private readonly claddingIndex = uniform(0);
	private readonly detailSeed = uniform(0);
	private readonly reflectance = uniform(1);
	private readonly tone: Node<'float'>;
	private disposed = false;

	/** Creates the material pair; instanced draws use the opaque material for every pane. */
	constructor(instanced: boolean) {
		this.tone = instanced ? attribute<'float'>(INSTANCE_TONE, 'float') : float(-1);
		this.opaque = this.opaqueMaterial();
		if (instanced) this.distant = this.distantMaterial();
		this.glass = instanced ? this.opaque : glazing.clearGlass(this.palette.lookup);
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
		for (const material of new Set([this.opaque, this.distant, this.glass])) material?.dispose();
	}

	private opaqueMaterial(): MeshStandardNodeMaterial {
		const { lookup } = this.palette;
		const material = new MeshStandardNodeMaterial({ side: FrontSide });
		// All branches write the same physical channels before standard lighting runs.
		const [color, emission] = [property('vec3'), property('vec3')];
		const [roughness, metalness] = [property('float'), property('float')];
		const channels = { color, emission, roughness, metalness };
		const nodes = { emissiveNode: emission, roughnessNode: roughness, metalnessNode: metalness };
		Object.assign(material, nodes);
		material.colorNode = Fn(({ material }) => {
			// Three.js also requests colorNode.a while casting. All of this stream is opaque.
			if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
			const { detail, brightness, pixel } = this.fragment();
			const facet = glazing.facetNormal().toVar();
			write(channels, { emission: vec3(0), roughness: 0.86, metalness: 0 });
			If(isCode(meta.x, Role.glass), () => {
				write(channels, glazing.parallaxGlass(lookup, detail, pixel, facet));
			})
				.ElseIf(isCode(meta.x, Role.door), () => {
					const door = glazing.slattedDoor(lookup, pixel);
					write(channels, { color: door, roughness: 0.58, metalness: SHEEN });
				})
				.Else(() => this.writeHull(channels, pixel, detail));
			return color.mul(brightness);
		})();
		return material;
	}

	/** Palette tone of the hull and its members, shaded by their finish. */
	private writeHull(surface: Channels, pixel: Node<'vec2'>, seed: Node<'float'>): void {
		const base = this.palette.lookup(meta.y.add(0.5)).toVar();
		const shade = float(1).toVar();
		const channels = { ...surface, shade };
		const cladding = () => claddingFactor(uv(), pixel, this.claddingIndex, seed).mul(groundShade());
		const seams = () => seam(uv().x, pixel.x, 0.8, 0.04).mul(-0.1).add(1);
		const slats = () => glazing.slatShade(uv().y, pixel.y, 1 / 14, 0.7).mul(0.75);
		const is = (finish: FinishName) => isCode(meta.z, Finish[finish]);
		If(is('cladding'), () => write(channels, { shade: cladding() }))
			.ElseIf(is('roof'), () => write(channels, { shade: seams(), roughness: 0.68 }))
			.ElseIf(is('interior'), () => write(channels, { shade: 0.42 }))
			.ElseIf(is('steel'), () => write(channels, { roughness: 0.45, metalness: SHEEN }))
			.ElseIf(is('pipe'), () => write(channels, { roughness: 0.42, metalness: SHEEN }))
			.ElseIf(is('louver'), () => write(channels, { shade: slats() }));
		write(channels, { color: base.mul(shade) });
	}

	private distantMaterial(): MeshStandardNodeMaterial {
		const { palette, reflectance, wall } = this;
		const material = new MeshStandardNodeMaterial({ roughness: 0.86 });
		material.colorNode = Fn(() => {
			const { detail, brightness, pixel } = this.fragment();
			const albedo = property('vec3');
			If(isCode(meta.x, Role.distant), () => {
				albedo.assign(wall.color(pixel, palette.lookup, reflectance, detail));
			}).Else(() => {
				// Drums keep the mean tone of their unresolved cladding.
				const mean = reflectance.mul(groundShade());
				const clad = isCode(meta.z, Finish.cladding).select(mean, float(1));
				albedo.assign(palette.lookup(meta.y.add(0.5)).mul(clad));
			});
			return albedo.mul(brightness);
		})();
		return material;
	}

	/** Detail seed and brightness of the instance, and the screen derivative of the UVs. */
	private fragment() {
		const { tone, detailSeed } = this;
		const detail = detailSeed.add(tone.max(0).mul(255).floor()).toVar();
		const brightness = tone.greaterThanEqual(0).select(mix(0.86, 1.14, tone), float(1));
		return { detail, brightness, pixel: fwidth(uv()).toVar() };
	}
}

/** Assigns a subset of the channels of one fragment. */
function write(channels: Channels, values: Readonly<Record<string, Node | number>>): void {
	for (const [name, value] of Object.entries(values)) channels[name].assign(value);
}

function isCode(value: Node<'float'>, code: number): Node<'bool'> {
	return value.sub(code).abs().lessThan(0.5);
}
