/** Tube facade passes share live paint, finish and glow across separate and instanced streams. */

import * as tsl from 'three/tsl';
import { BackSide, type MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import { MaterialRole } from '../../sim/grammars/index.ts';
import {
	roleOf,
	TUBE_SURFACE as Surface,
	TUBE_COLOR,
	TUBE_DEFAULTS,
	TUBE_SURFACE_LAYER,
	tube
} from '../../sim/grammars/tube/index.ts';
import {
	createChannelMaterial,
	type FacadeShading,
	type FacadeShadingContext,
	INSTANCE_TONE,
	isCode,
	isRole,
	meta,
	write
} from './facade-shading.ts';
import { RoleFinishes } from './role-finishes.ts';
import { diffuseGlass, farWall, glazing, type Panes } from './tube-glass.ts';
import { TubePaint } from './tube-palettes.ts';
import { relief, sheetNormal, surface, type TubeChannels } from './tube-patterns.ts';

const { float, Fn, If, normalViewGeometry, uniform, uv, vec3 } = tsl;
type Pixel = Node<'vec2'>;
type Pass = 'solid' | 'glass' | 'merged' | 'distant';
const layers = { structure: 1, services: 2, skin: 3 };
const layerCodes = tsl.array(Object.values(TUBE_SURFACE_LAYER).map((key) => float(layers[key])));
/** Painted hardware and catwalk grates are metal, so `roof` colors the roof slab alone. */
const finishRoles = tsl.array(
	Object.values(Surface).map((code) => {
		const isMetal = code === Surface.hardware || code === Surface.grate;
		return float(isMetal ? MaterialRole.metal : roleOf(code));
	})
);
const isRoofSlab = surface(Surface.concrete).and(isCode(meta.z, TUBE_COLOR.charcoal));
/** Far glass walls carry the color of their mullions. */
const isFarFrame = isRole(MaterialRole.distant).and(surface(Surface.glass));
/** Role that styles a fragment. */
const styleRole = isRoofSlab.select(
	float(MaterialRole.roof),
	isFarFrame.select(float(MaterialRole.metal), finishRoles.element(tsl.int(meta.y.round())))
);

/** Owns the retained Tube programs for one Envelope or instanced prototype. */
export class TubeShading implements FacadeShading {
	readonly opaque: MeshStandardNodeMaterial;
	readonly glass: MeshStandardNodeMaterial;
	readonly distant?: MeshStandardNodeMaterial;
	private readonly paint = new TubePaint();
	private readonly finish = uniform(TUBE_DEFAULTS.finish);
	private readonly glow = uniform(TUBE_DEFAULTS.glow);
	private readonly finishes = new RoleFinishes(styleRole);
	private readonly panes: Panes = { glow: this.glow, finishes: this.finishes };
	private readonly layer = uniform(0);
	private readonly silhouette = uniform(0);
	private disposed = false;

	/** Build only the passes used by this draw. Instanced streams include opaque glazing. */
	constructor(instanced: boolean, context?: FacadeShadingContext) {
		this.opaque = this.program(instanced ? 'merged' : 'solid', context);
		this.glass = instanced ? this.opaque : this.program('glass', context);
		if (instanced) this.distant = this.program('distant', context);
	}

	/** Validate the authored design before changing shared uniforms at scene cadence. */
	setValues(params: EnvelopeAttributes): void {
		const { palette, finish, glow } = tube.extract(params);
		this.paint.set(palette);
		this.finish.value = finish;
		this.glow.value = glow;
	}

	/** Repaints roles under the steel, duct and sheet relief, which a pattern replaces. */
	setSurfaces(surfaces: Palette): void {
		this.finishes.set(surfaces);
	}

	/** Tube has no renderer-wide overrides. */
	track(): void {}

	/** Release each distinct pass once, even if the owner repeats teardown. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.opaque.dispose();
		if (this.glass !== this.opaque) this.glass.dispose();
		this.distant?.dispose();
	}

	private program(pass: Pass, context?: FacadeShadingContext) {
		const { material, channels } = createChannelMaterial();
		const pixel = tsl.fwidth(uv());
		material.name = `tube-${pass}`;
		material.shadowSide = BackSide;
		material.receivedShadowPositionNode = context?.shadowReceiver.positionNode() ?? null;
		// Distant walls count bays in their UVs, so metric ripples would not fit them.
		if (pass !== 'distant')
			material.normalNode = isRole(MaterialRole.distant).select(
				normalViewGeometry,
				sheetNormal(pixel)
			);
		const layer = layerCodes.element(tsl.int(meta.y.round()));
		material.maskNode = this.layer.equal(0).or(this.layer.equal(layer));
		material.outputNode = tsl.vec4(tsl.output.rgb.mul(this.silhouette.oneMinus()), 1);
		material.userData.tubeView = { layer: this.layer, silhouette: this.silhouette };
		material.colorNode = Fn(({ material }) => {
			if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
			const width = pixel.toVar();
			write(channels, {
				color: this.finishes.tint(styleRole, this.paint.at(meta.z)),
				metalness: 0.14,
				roughness: this.finish.mul(-0.37).add(0.66),
				emission: vec3(0)
			});
			this.shade(pass, channels, width);
			if (pass === 'solid' || pass === 'glass') return channels.color;
			const tone = tsl.attribute<'float'>(INSTANCE_TONE, 'float');
			return channels.color.mul(tone.lessThan(0).select(float(1), tone.mul(0.5).add(0.75)));
		})();
		return material;
	}

	private shade(pass: Pass, out: TubeChannels, width: Pixel) {
		const shadeColor = () => void out.color.mulAssign(meta.w.mul(0.68).add(0.32));
		const { finishes, panes } = this;
		const far = () => farWall(out, width, panes);
		const isFar = isRole(MaterialRole.distant);
		const solid = () => {
			relief(out, width, this.finish);
			If(finishes.isStyled(), () => write(out, { ...finishes.surface(uv(), out.color) }));
			shadeColor();
		};
		const glass = () => glazing(out, width, panes);
		// The triangle budget may turn single walls distant at every LOD.
		if (pass === 'solid') return If(isFar, far).Else(solid);
		if (pass === 'glass') return glass();
		if (pass === 'merged') {
			return If(isFar, far).ElseIf(isRole(MaterialRole.glass), glass).Else(solid);
		}
		If(isFar, far)
			.ElseIf(isRole(MaterialRole.glass), () => diffuseGlass(out, panes, float(0)))
			.Else(shadeColor);
	}
}
