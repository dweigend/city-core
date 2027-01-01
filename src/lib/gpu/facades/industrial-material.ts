/** Industrial facade shading for the baked hull, members and opaque or clear glazing streams. */

import { attribute, Fn, float, fwidth, If, mix, property, uniform, uv, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import { CLADDING_KINDS, grammars, MaterialRole as Role } from '../../sim/grammars/index.ts';
import { Finish, type FinishName } from '../../sim/grammars/industrial/industrial-mesh.ts';
import { hashSeed } from '../../sim/seeded-random.ts';
import * as shading from './facade-shading.ts';
import { claddingFactor, distantReflectance, groundShade, seam } from './facade-surface.ts';
import { DistantWall } from './industrial-distant.ts';
import * as glazing from './industrial-glass.ts';
import { IndustrialPalette } from './industrial-palettes.ts';
import { RoleFinishes } from './role-finishes.ts';

const { isCode, isRole, meta, write } = shading;
type Channels = Parameters<typeof write>[0];

/** Metalness of painted steel. More only darkens it, because the stage has no reflections. */
const SHEEN = 0.12;

/** Owns the industrial materials and their live cladding, palette, wall and seed uniforms (A8). */
export class IndustrialShading implements shading.FacadeShading {
	readonly opaque: MeshStandardNodeMaterial;
	readonly glass: MeshStandardNodeMaterial;
	readonly distant?: MeshStandardNodeMaterial;
	private readonly palette = new IndustrialPalette();
	private readonly finishes = new RoleFinishes();
	private readonly wall = new DistantWall(this.finishes);
	private readonly claddingIndex = uniform(0);
	private readonly detailSeed = uniform(0);
	private readonly reflectance = uniform(1);
	private readonly tone: Node<'float'>;
	private disposed = false;

	/** Creates the material pair; instanced draws use the opaque material for every pane. */
	constructor(instanced: boolean, context?: shading.FacadeShadingContext) {
		this.tone = instanced ? attribute<'float'>(shading.INSTANCE_TONE, 'float') : float(-1);
		this.opaque = this.opaqueMaterial();
		if (instanced) this.distant = this.distantMaterial();
		this.glass = instanced ? this.opaque : glazing.clearGlass(this.palette.lookup, this.finishes);
		for (const material of [this.opaque, this.distant, this.glass]) {
			if (!material) continue;
			// The inner hull sheet casts almost in the plane of the outer one.
			material.receivedShadowPositionNode = context?.shadowReceiver.sheetPositionNode() ?? null;
		}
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

	/** Recolors the palette tones of each role. Its cladding stays unless a finish has a pattern. */
	setSurfaces(surfaces: Palette): void {
		this.palette.setSurfaces(surfaces);
		this.finishes.set(surfaces);
	}

	/** Industrial shading has no frame-cadence style overrides. */
	track(): void {}

	/** Releases each distinct material once; repeated calls are harmless. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		for (const material of new Set([this.opaque, this.distant, this.glass])) material?.dispose();
	}

	private opaqueMaterial(): MeshStandardNodeMaterial {
		const { finishes } = this;
		const { lookup } = this.palette;
		const { material, channels } = shading.createChannelMaterial();
		material.colorNode = Fn(({ material }) => {
			// Three.js also requests colorNode.a while casting. All of this stream is opaque.
			if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
			const { detail, brightness, pixel } = this.fragment();
			const facet = glazing.facetNormal().toVar();
			write(channels, { emission: vec3(0), roughness: 0.86, metalness: 0 });
			If(isRole(Role.glass), () => {
				write(channels, glazing.parallaxGlass({ lookup, finishes, pixel }, detail, facet));
			})
				.ElseIf(isRole(Role.door), () => {
					const color = glazing.slattedDoor({ lookup, finishes, pixel });
					const leaf = { color, roughness: float(0.58), metalness: float(SHEEN) };
					write(channels, { ...finishes.over(Role.door, leaf), color });
				})
				.Else(() => this.writeHull(channels, pixel, detail));
			return channels.color.mul(brightness);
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
		const { finishes } = this;
		const plain = base.mul(shade).toVar();
		write(channels, { color: plain });
		If(finishes.isStyled(), () => write(channels, { ...finishes.surface(uv(), plain) }));
	}

	private distantMaterial(): MeshStandardNodeMaterial {
		const { palette, reflectance, wall } = this;
		const material = new MeshStandardNodeMaterial({ roughness: 0.86 });
		material.colorNode = Fn(() => {
			const { detail, brightness, pixel } = this.fragment();
			const albedo = property('vec3');
			If(isRole(Role.distant), () => {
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
