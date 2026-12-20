/** TSL shading of the historic facade grammar: all eleven roles, glazing and live A8 uniforms. */

import {
	attribute,
	float,
	frontFacing,
	mix,
	mx_noise_float,
	normalView,
	positionViewDirection,
	positionWorld,
	select,
	sin,
	smoothstep,
	uniform,
	uv,
	vec3
} from 'three/tsl';
import { DoubleSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import { grammars, type HistoricParams, MaterialRole as Role } from '../../sim/grammars/index.ts';
import type { EnvelopeOverrides } from './facade-overrides.ts';
import type { FacadeShading } from './facade-shading.ts';
import { distantCell } from './historic-distant.ts';
import { masonry, rgb, roofing } from './historic-masonry.ts';

type Scalar = Node<'float'>;
type Tone = Node<'vec3'>;

/** `(role, drift, phase, visibility)` written by the grammar's mesh writer. */
const meta = attribute<'vec4'>('matMeta', 'vec4');
/** Albedo of the unlit room seen through the glazing on inner wall faces. */
const INTERIOR = rgb(0x1d1a17);

/**
 * Opaque and glass materials of one historic Envelope. `warmth`, `banding`, `gable`, `craft`
 * and `detail` are live uniforms: changing them never touches CPU data or vertex buffers (A8).
 */
export class HistoricShading implements FacadeShading {
	readonly warmth = uniform(grammars.historic.defaults.warmth);
	readonly banding = uniform(grammars.historic.defaults.banding);
	readonly gable = uniform(grammars.historic.defaults.gable);
	readonly craft = uniform(grammars.historic.defaults.craft);
	readonly detail = uniform(grammars.historic.defaults.detailLevel);
	readonly opaque = createOpaque(this);
	readonly glass = createGlass();
	private authored: Readonly<HistoricParams> = grammars.historic.defaults;

	/** Validates and keeps the authored coordinates; uniforms follow on the next `track()`. */
	setValues(params: EnvelopeAttributes): void {
		this.authored = grammars.historic.extract(params);
	}

	/** Writes the five uniforms; a non-null override replaces the authored value. */
	track(overrides: Readonly<EnvelopeOverrides>): void {
		const { authored } = this;
		this.warmth.value = overrides.warmth ?? authored.warmth;
		this.banding.value = authored.banding;
		this.gable.value = authored.gable;
		this.craft.value = authored.craft;
		this.detail.value = authored.detailLevel;
	}

	/** Releases both materials; repeated calls are harmless. */
	dispose(): void {
		this.opaque.dispose();
		this.glass.dispose();
	}
}

/** Double-sided relief: inner faces render as dim interior behind the translucent panes. */
function createOpaque(look: HistoricShading): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({ side: DoubleSide });
	const tones = masonry(look.warmth, look.banding);
	const { roof, terra } = roofing(look.warmth, look.banding, look.gable);
	const fibre = mx_noise_float(positionWorld.mul(vec3(3, 26, 3)))
		.mul(0.12)
		.add(0.94);
	const oak = mix(rgb(0x7a5534), rgb(0x4a2c1a), look.craft).mul(fibre);
	const albedo = byRole<Tone>(
		[
			[Role.trim, tones.trim],
			[Role.accent, tones.accent],
			[Role.plinth, tones.plinth],
			[Role.timber, oak],
			[Role.roof, roof],
			[Role.metal, rgb(0x23272b)],
			[Role.spandrel, tones.spandrel],
			[Role.door, rgb(0x5a2b1c).mul(fibre)]
		],
		tones.wall
	);
	const dressed = albedo.mul(meta.y.add(1)).mul(mix(0.62, 1, meta.w));
	const distant = distantCell(meta, tones.tone, tones.trim, look.detail);
	const surface = select(isRole(Role.distant), distant, dressed);
	material.colorNode = select(frontFacing, surface, INTERIOR);
	material.roughnessNode = roughness(terra);
	material.metalnessNode = select(isRole(Role.metal), float(0.55), float(0));
	return material;
}

/** Matte masonry, satin trim and timber, glazed tiles and oiled iron. */
function roughness(terra: Scalar): Scalar {
	return byRole<Scalar>(
		[
			[Role.trim, float(0.74)],
			[Role.timber, float(0.68)],
			[Role.roof, mix(0.5, 0.78, terra)],
			[Role.metal, float(0.42)],
			[Role.door, float(0.56)]
		],
		float(0.9)
	);
}

/** Translucent panes (`matMeta.w` opacity face-on) with drawn curtains and a Fresnel sky sheen. */
function createGlass(): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({ transparent: true, roughness: 0.06 });
	const along = uv().x;
	const folds = sin(along.mul(48)).mul(0.25).add(0.75);
	const drape = smoothstep(
		0.35,
		0.75,
		mx_noise_float(vec3(along.mul(0.9), positionWorld.y.mul(0.25), 3))
	);
	const fresnel = normalView.dot(positionViewDirection).abs().oneMinus().pow(3);
	material.colorNode = mix(rgb(0x26303c), rgb(0x7a634c), drape.mul(folds).mul(0.6));
	material.emissiveNode = mix(rgb(0x0e1218), rgb(0x9fb6cc), fresnel.mul(0.7).add(0.16)).mul(0.5);
	material.metalnessNode = mix(0.1, 0.6, fresnel);
	material.opacityNode = mix(meta.w, 1, fresnel);
	return material;
}

function isRole(role: Role) {
	return meta.x.sub(role).abs().lessThan(0.5);
}

/** Selects one value per role id, falling back for the wall and any unlisted role. */
function byRole<T extends Tone | Scalar>(values: readonly (readonly [Role, T])[], fallback: T): T {
	let result = fallback;
	for (const [role, value] of values) result = select(isRole(role), value, result) as T;
	return result;
}
