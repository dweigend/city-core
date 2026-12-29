/** Tube facade passes share live paint, finish and glow across separate and instanced streams. */

import * as tsl from 'three/tsl';
import { BackSide, type MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import { MaterialRole } from '../../sim/grammars/index.ts';
import {
	TUBE_SURFACE as Surface,
	TUBE_DEFAULTS,
	TUBE_SURFACE_LAYER,
	tube
} from '../../sim/grammars/tube/index.ts';
import {
	createChannelMaterial,
	type FacadeShading,
	type FacadeShadingContext,
	INSTANCE_TONE,
	isRole,
	meta,
	write
} from './facade-shading.ts';
import { TubePaint } from './tube-palettes.ts';
import { relief, seam, sheetNormal, surface, type TubeChannels, wave } from './tube-patterns.ts';

const { color, float, Fn, If, mix, smoothstep, uniform, uv, vec3 } = tsl;
const { normalViewGeometry, positionViewDirection } = tsl;
type Scalar = Node<'float'>;
type Pixel = Node<'vec2'>;
type Pass = 'solid' | 'glass' | 'merged' | 'distant';
const layers = { structure: 1, services: 2, skin: 3 };
const layerCodes = tsl.array(Object.values(TUBE_SURFACE_LAYER).map((key) => float(layers[key])));
const sky = normalViewGeometry.dot(positionViewDirection).abs().saturate().oneMinus().pow(2.6);

/** Owns the retained Tube programs for one Envelope or instanced prototype. */
export class TubeShading implements FacadeShading {
	readonly opaque: MeshStandardNodeMaterial;
	readonly glass: MeshStandardNodeMaterial;
	readonly distant?: MeshStandardNodeMaterial;
	private readonly paint = new TubePaint();
	private readonly finish = uniform(TUBE_DEFAULTS.finish);
	private readonly glow = uniform(TUBE_DEFAULTS.glow);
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
				color: this.paint.at(meta.z),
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
		const far = () => farWall(out, width, this.glow);
		const isFar = isRole(MaterialRole.distant);
		const solid = () => {
			relief(out, width, this.finish);
			shadeColor();
		};
		const glass = () => glazing(out, width, this.glow);
		// The triangle budget may turn single walls distant at every LOD.
		if (pass === 'solid') return If(isFar, far).Else(solid);
		if (pass === 'glass') return glass();
		if (pass === 'merged') {
			return If(isFar, far).ElseIf(isRole(MaterialRole.glass), glass).Else(solid);
		}
		If(isFar, far)
			.ElseIf(isRole(MaterialRole.glass), () => diffuseGlass(out, this.glow, float(0)))
			.Else(shadeColor);
	}
}

function diffuseGlass(out: TubeChannels, glow: Scalar, rib: Scalar) {
	const milk = color(0xd7e9e3).mul(rib.mul(0.13).add(0.93));
	write(out, { color: milk, emission: milk.mul(glow.mul(0.32).add(0.11)), roughness: 0.38 });
}

function glazing(out: TubeChannels, width: Pixel, glow: Scalar) {
	write(out, { roughness: 0.17, metalness: 0.07 });
	If(surface(Surface.fluted), () => diffuseGlass(out, glow, wave(uv().x, width.x, 0.125)))
		.ElseIf(surface(Surface.capsule), () => {
			const rail = seam(uv().x.add(0.5), width.x, 1, 0.055);
			write(out, {
				color: mix(color(0x74aeba), color(0xe4fafb), sky),
				emission: color(0xffbb60).mul(rail.mul(1.7).add(0.18)).mul(glow)
			});
		})
		.Else(() => room(out, width, glow));
}

// Intersect the inward view ray with the first exit plane of a unit room.
function roomExit() {
	const up = tsl.cameraViewMatrix.mul(tsl.vec4(0, 1, 0, 0)).xyz;
	const inward = positionViewDirection.negate();
	const size = vec3(4.2, 3, 3.6);
	const origin = vec3(uv(), 0).div(size).fract();
	const ray = vec3(
		inward.dot(up.cross(normalViewGeometry)),
		inward.dot(up),
		inward.dot(normalViewGeometry).abs()
	).div(size);
	const remaining = vec3(0.5).sub(origin.sub(0.5).mul(ray.sign()));
	const exit = remaining.div(ray.abs().max(0.00001));
	return origin.add(ray.mul(exit.x.min(exit.y).min(exit.z)));
}

function room(out: TubeChannels, width: Pixel, glow: Scalar) {
	const hit = roomExit();
	const slab = smoothstep(0.015, 0.095, hit.y.min(hit.y.oneMinus())).oneMinus();
	const wall = color(0x244652).mul(smoothstep(0.92, 1, hit.z).mul(0.4).add(0.66));
	const interior = mix(wall, mix(color(0x142932), color(0x56717b), hit.y), slab);
	const beam = smoothstep(0.04, 0.115, hit.y.sub(0.82).abs()).oneMinus();
	const strip = smoothstep(0.02, 0.072, hit.z.sub(0.42).abs())
		.oneMinus()
		.mul(hit.y.saturate().pow(12));
	const light = beam
		.max(strip)
		.mul(smoothstep(0.04, 0.36, hit.z))
		.mul(smoothstep(0.39, 0.92, meta.w))
		.mul(glow);
	const mullion = seam(uv().x, width.x, 1.4, 0.023).max(seam(uv().y, width.y, 3, 0.056));
	const reflection = color(0xa6cde6).mul(sky);
	const lamp = color(0xffcc8e).mul(light).mul(sky.oneMinus());
	write(out, {
		color: mix(interior.mul(sky.oneMinus()).add(reflection), color(0x14222a), mullion),
		emission: lamp.add(reflection.mul(0.42)).mul(mullion.oneMinus())
	});
}

// Distant UVs count bays and storeys. Only glass and corrugated walls have openings.
function farWall(out: TubeChannels, width: Pixel, glow: Scalar) {
	const { x, y } = uv();
	const roll = tsl.hash(x.floor().add(y.floor().mul(173)).add(1000));
	const transom = seam(y.sub(0.085), width.y, 1, 0.095);
	const curtain = seam(x, width.x, 1 / 3, 0.008)
		.max(transom)
		.oneMinus();
	const ribbon = seam(y.sub(0.55), width.y, 1, 0.2).mul(seam(x.sub(0.5), width.x, 1, 0.34));
	const pane = surface(Surface.glass).select(
		curtain,
		surface(Surface.corrugated).select(ribbon, float(0))
	);
	const grille = wave(y, width.y, 0.06).mul(0.27).add(0.46);
	const wall = out.color.mul(surface(Surface.louver).select(grille, float(0.77)));
	const warm = smoothstep(0.55, 0.95, roll).mul(glow).mul(pane).mul(y.fract()).mul(0.34);
	If(surface(Surface.fluted), () => diffuseGlass(out, glow, wave(x, width.x, 0.1))).Else(() =>
		write(out, {
			color: mix(wall, mix(color(0x244652), color(0xa6cde6), sky), pane),
			emission: color(0xffcc8e).mul(warm),
			roughness: pane.mul(-0.38).add(0.55)
		})
	);
}
