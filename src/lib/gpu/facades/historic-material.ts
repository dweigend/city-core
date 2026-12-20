/** TSL shading of the historic facade grammar: all eleven roles, glazing and live A8 uniforms. */

import {
	attribute,
	float,
	mix,
	mx_noise_float,
	positionWorld,
	select,
	uniform,
	vec3
} from 'three/tsl';
import { FrontSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import { grammars, type HistoricParams, MaterialRole as Role } from '../../sim/grammars/index.ts';
import type { EnvelopeOverrides } from './facade-overrides.ts';
import type { FacadeShading } from './facade-shading.ts';
import { distantCell } from './historic-distant.ts';
import { glazing } from './historic-glass.ts';
import { masonry, rgb, roofing } from './historic-masonry.ts';

type Scalar = Node<'float'>;
type Tone = Node<'vec3'>;

/** `(role, drift, phase, visibility)` written by the grammar's mesh writer. */
const meta = attribute<'vec4'>('matMeta', 'vec4');
/** Per-instance warmth of an `EnvelopeSet` placement; negative keeps the authored warmth. */
export const INSTANCE_WARMTH = 'instanceWarmth';

/**
 * Opaque and glass materials of one historic Envelope or `EnvelopeSet` prototype. `warmth`,
 * `banding`, `gable`, `craft` and `detail` are live uniforms: changing them never touches CPU
 * data or vertex buffers (A8). Walls are front-side only and the glazing is opaque.
 */
export class HistoricShading implements FacadeShading {
	readonly warmth = uniform(grammars.historic.defaults.warmth);
	readonly banding = uniform(grammars.historic.defaults.banding);
	readonly gable = uniform(grammars.historic.defaults.gable);
	readonly craft = uniform(grammars.historic.defaults.craft);
	readonly detail = uniform(grammars.historic.defaults.detailLevel);
	/** `override - authored` warmth, added to per-instance warmth while an override is set. */
	readonly warmthShift = uniform(0);
	readonly opaque: MeshStandardNodeMaterial;
	readonly glass: MeshStandardNodeMaterial;
	private authored: Readonly<HistoricParams> = grammars.historic.defaults;

	/**
	 * Creates both materials.
	 *
	 * @param instanced - Read `instanceWarmth` per instance and shade `Role.glass` in `opaque`,
	 * so one instanced draw covers relief and glazing.
	 */
	constructor(instanced = false) {
		const placed = attribute<'float'>(INSTANCE_WARMTH, 'float');
		const warmth = instanced
			? select(placed.lessThan(0), this.warmth, placed.add(this.warmthShift).clamp())
			: this.warmth;
		this.opaque = createOpaque(this, warmth);
		this.glass = createGlass();
	}

	/** Validates and keeps the authored coordinates; uniforms follow on the next `track()`. */
	setValues(params: EnvelopeAttributes): void {
		this.authored = grammars.historic.extract(params);
	}

	/** Writes the uniforms; a non-null override replaces the authored value. */
	track(overrides: Readonly<EnvelopeOverrides>): void {
		const { authored } = this;
		this.warmth.value = overrides.warmth ?? authored.warmth;
		this.warmthShift.value = this.warmth.value - authored.warmth;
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

/** Front-side relief; `Role.glass` fragments (instanced streams only) use the glazing. */
function createOpaque(look: HistoricShading, warmth: Scalar): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({ side: FrontSide });
	const tones = masonry(warmth, look.banding);
	const { roof, terra } = roofing(warmth, look.banding, look.gable);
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
	const glass = glazing();
	const isGlass = isRole(Role.glass);
	material.colorNode = select(isGlass, glass.color, select(isRole(Role.distant), distant, dressed));
	material.emissiveNode = select(isGlass, glass.emissive, vec3(0));
	material.roughnessNode = select(isGlass, glass.roughness, roughness(terra));
	material.metalnessNode = select(isGlass, glass.metalness, metalness());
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

function metalness(): Scalar {
	return select(isRole(Role.metal), float(0.55), float(0));
}

/** Opaque panes of the separate glass stream of a single facade draw. */
function createGlass(): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({ side: FrontSide });
	const glass = glazing();
	material.colorNode = glass.color;
	material.emissiveNode = glass.emissive;
	material.roughnessNode = glass.roughness;
	material.metalnessNode = glass.metalness;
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
