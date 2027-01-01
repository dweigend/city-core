/** Brutalist concrete, with retained finish data and live tone, finish, glow and glass (A8). */

import {
	attribute,
	cameraViewMatrix,
	context,
	cross,
	Fn,
	float,
	fwidth,
	If,
	mix,
	normalView,
	normalViewGeometry,
	normalWorldGeometry,
	positionGeometry,
	positionWorld,
	texture,
	uniform,
	uv,
	varying,
	vec2,
	vec3,
	vec4
} from 'three/tsl';
import {
	BackSide,
	type DataArrayTexture,
	type Material,
	MeshLambertNodeMaterial,
	type Node,
	Vector3
} from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import { grammars, MaterialRole } from '../../sim/grammars/index.ts';
import { createBrutalistDistant } from './brutalist-distant.ts';
import { BRUTALIST_FINISHES, createBrutalistFinish, finishScale } from './brutalist-finish.ts';
import {
	brutalistGlassColor,
	createBrutalistGlass,
	type GlazingUniforms,
	tintedPane
} from './brutalist-glass.ts';
import {
	type FacadeShading,
	type FacadeShadingContext,
	INSTANCE_TONE,
	isRole,
	meta
} from './facade-shading.ts';
import { RoleFinishes } from './role-finishes.ts';

/** Meters along and up a wall, or across a level face, from varyings that the panes already use. */
const wallChart = normalWorldGeometry.y
	.abs()
	.greaterThan(0.7)
	.select(positionWorld.xz, vec2(uv().x, positionWorld.y));

/**
 * Owns the material programs of one facade or instanced prototype, and their finish array unless
 * the context shares one.
 */
export class BrutalistShading implements FacadeShading {
	/** Lambert concrete, including the optical glazing in merged instance streams. */
	readonly opaque: MeshLambertNodeMaterial;
	/** Optical glazing of a standalone Envelope. */
	readonly glass: Material;
	/** Filtered LOD 2 wall program for instances. */
	readonly distant?: MeshLambertNodeMaterial;
	private readonly map: DataArrayTexture;
	private readonly ownsMap: boolean;
	private readonly finish = uniform(0);
	/** Horizontal and vertical repeats per meter and the albedo contrast of the finish. */
	private readonly scale = uniform(new Vector3(...finishScale('smooth')));
	private readonly tone = uniform(0.35);
	private readonly glazing = { glow: uniform(0.1), glass: uniform(0) };
	private readonly solid = uniform(0.72);
	private readonly finishes = new RoleFinishes();
	private disposed = false;

	/** Creates the material pair and, for instances, a filtered distant material. */
	constructor(instanced: boolean, context?: FacadeShadingContext) {
		const shared = context?.brutalistFinish?.();
		this.map = shared ?? createBrutalistFinish();
		this.ownsMap = !shared;
		const mineral = concreteColor(this.tone, instanced, this.finishes);
		this.opaque = this.concrete(mineral, instanced, context);
		this.glass = instanced ? this.opaque : createBrutalistGlass(this.glazing, this.finishes);
		if (instanced) {
			this.opaque.emissiveNode = mergedGlazing(this.glazing, this.finishes);
			this.distant = createBrutalistDistant(
				mineral,
				{ solid: this.solid, glass: this.glazing.glass, finishes: this.finishes },
				context
			);
		}
	}

	/** Reads validated authored params and writes uniforms without touching geometry. */
	setValues(params: EnvelopeAttributes): void {
		const { finish, tone, glow, glass, solid } = grammars.brutalist.extract(params);
		this.finish.value = BRUTALIST_FINISHES.indexOf(finish);
		this.scale.value.set(...finishScale(finish));
		this.tone.value = tone;
		this.glazing.glow.value = glow;
		this.glazing.glass.value = glass === 'mixed' ? 1 : 0;
		this.solid.value = solid;
	}

	/** Recolors roles live. The cast relief stays, and Lambert concrete has no gloss to change. */
	setSurfaces(surfaces: Palette): void {
		this.finishes.set(surfaces);
	}

	/** Brutalist uses authored appearance and instance tones. */
	track(): void {}

	/** Releases an owned finish array and each distinct material once. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		if (this.ownsMap) this.map.dispose();
		for (const material of new Set([this.opaque, this.glass, this.distant])) material?.dispose();
	}

	private concrete(
		mineral: Node<'vec3'>,
		instanced: boolean,
		shading?: FacadeShadingContext
	): MeshLambertNodeMaterial {
		const material = new MeshLambertNodeMaterial({
			name: instanced ? 'brutalist-merged' : 'brutalist-concrete',
			shadowSide: BackSide
		});
		const chart = varying(finishChart(this.scale), 'brutalistFinishUV');
		const sample = texture(this.map, chart).depth(this.finish);
		material.colorNode = Fn(({ material }) => {
			if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
			const finish = sample.r
				.sub(128 / 255)
				.mul(this.scale.z)
				.add(1);
			// The sample stays above the branch, because its mip level needs uniform control flow.
			const cast = mineral.mul(finish).toVar();
			const { color } = this.finishes.surface(wallChart, cast);
			const albedo = this.finishes.isStyled().select(color, cast);
			return instanced ? isRole(MaterialRole.glass).select(vec3(0), albedo) : albedo;
		})();
		material.normalNode = reliefNormal(sample.gb);
		material.aoNode = meta.y.oneMinus();
		material.contextNode = context({ getGI: soffitIrradiance });
		material.receivedShadowPositionNode = shading?.shadowReceiver.positionNode() ?? null;
		return material;
	}
}

function finishChart(scale: Node<'vec3'>): Node<'vec2'> {
	const height = scale.y.greaterThan(0).select(positionGeometry.y.mul(scale.y), uv().y);
	return vec2(uv().x.mul(scale.x), height);
}

function concreteColor(
	authored: Node<'float'>,
	instanced: boolean,
	finishes: RoleFinishes
): Node<'vec3'> {
	const placement = instanced ? attribute<'float'>(INSTANCE_TONE, 'float') : float(-1);
	const tone = placement.greaterThanEqual(0).select(placement, authored);
	const concrete = mix(vec3(0.47, 0.49, 0.5), vec3(0.59, 0.52, 0.41), tone);
	const relief = isRole(MaterialRole.trim).select(float(1.13), float(1));
	const base = isRole(MaterialRole.plinth).select(float(0.92), relief);
	const stone = isRole(MaterialRole.accent).select(concrete.mul(0.53), concrete.mul(base));
	const roof = isRole(MaterialRole.roof).select(vec3(0.24, 0.224, 0.19), stone);
	const frame = isRole(MaterialRole.metal).select(vec3(0.043, 0.034, 0.025), roof);
	const slab = isRole(MaterialRole.spandrel).select(vec3(0.103, 0.096, 0.084), frame);
	return varying(finishes.tint(finishes.slot, slab), 'brutalistMineral');
}

// Nearby paving returns some indirect light to the downward faces of deep reveals.
function soffitIrradiance(): Node<'vec3'> {
	const down = varying(normalWorldGeometry.y.negate().max(0), 'brutalistSoffit');
	return vec3(down.mul(0.2));
}

// `up` is constant per camera, so the fragment stage reads it from the view matrix without a varying.
function reliefNormal(slopes: Node<'vec2'>): Node<'vec3'> {
	const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
	const tangent = varying(cross(up, normalViewGeometry), 'brutalistReliefTangent');
	const plane = varying(normalView, 'brutalistPlaneNormal');
	return Fn(() => {
		const normal = plane.toVar();
		If(isRole(MaterialRole.wall), () => {
			const strength = slopes
				.sub(128 / 255)
				.mul(0.38)
				.toVar();
			normal.addAssign(tangent.mul(strength.x));
			normal.addAssign(up.mul(strength.y));
		});
		return normal.normalize();
	})();
}

function mergedGlazing(uniforms: GlazingUniforms, finishes: RoleFinishes): Node<'vec3'> {
	return Fn(() => {
		// WGSL allows derivatives only in uniform control flow, so they precede the role branch.
		const pixel = fwidth(uv()).toVar();
		const pane = vec3(0).toVar();
		If(isRole(MaterialRole.glass), () => {
			pane.assign(tintedPane(brutalistGlassColor(uniforms, pixel), finishes));
		});
		return pane;
	})();
}
