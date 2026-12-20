/** TSL shading of the historic facade grammar: all eleven roles, glazing and live A8 uniforms. */

import {
	attribute,
	Fn,
	If,
	mix,
	mx_noise_float,
	positionWorld,
	property,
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
import { masonry, pixelWidths, rgb, roofing } from './historic-masonry.ts';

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
	/** Instanced glazing shares the relief material and its role branch. */
	readonly glass: MeshStandardNodeMaterial;
	private disposed = false;
	private authored: Readonly<HistoricParams> = grammars.historic.defaults;

	/**
	 * Creates the relief material with independent uniforms per prototype.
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
		this.glass = instanced ? this.opaque : createGlass();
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

	/** Releases the allocated materials; repeated calls are harmless. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.opaque.dispose();
		if (this.glass !== this.opaque) this.glass.dispose();
	}
}

/** One branch writes all standard material channels, including opaque instanced glass. */
function createOpaque(look: HistoricShading, warmth: Scalar): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({ side: FrontSide });
	const emission = property('vec3');
	const roughness = property('float');
	const metalness = property('float');
	material.colorNode = Fn(() => {
		const pixels = pixelWidths();
		const tint = warmth.toVar();
		const tones = masonry(tint, look.banding, pixels.wall);
		const color = property('vec3');
		emission.assign(vec3(0));
		roughness.assign(0.9);
		metalness.assign(0);
		If(isRole(Role.glass), () => {
			const glass = glazing();
			color.assign(glass.color);
			emission.assign(glass.emissive);
			roughness.assign(glass.roughness);
			metalness.assign(glass.metalness);
		})
			.ElseIf(isRole(Role.distant), () => {
				color.assign(distantCell(meta, tones.tone, tones.trim, look.detail, pixels.cell));
			})
			.Else(() => {
				const roof = roofing(tint, look.banding, look.gable, pixels);
				const albedo = relief(look.craft, tones, roof, roughness, metalness);
				color.assign(albedo.mul(meta.y.add(1)).mul(mix(0.62, 1, meta.w)));
			});
		return color;
	})();
	material.emissiveNode = emission;
	material.roughnessNode = roughness;
	material.metalnessNode = metalness;
	return material;
}

/** TSL evaluates each surface expression only in the branch that assigns it. */
function relief(
	craft: Scalar,
	tones: ReturnType<typeof masonry>,
	roof: ReturnType<typeof roofing>,
	roughness: Scalar,
	metalness: Scalar
): Tone {
	const color = property('vec3');
	const paint =
		(tone: Tone, finish: Scalar | number = 0.9, metal = 0) =>
		() => {
			color.assign(tone);
			roughness.assign(finish);
			metalness.assign(metal);
		};
	If(isRole(Role.wall), paint(tones.wall))
		.ElseIf(isRole(Role.trim), paint(tones.trim, 0.74))
		.ElseIf(isRole(Role.accent), paint(tones.accent))
		.ElseIf(isRole(Role.plinth), paint(tones.plinth))
		.ElseIf(isRole(Role.spandrel), paint(tones.spandrel))
		.ElseIf(isRole(Role.roof), paint(roof.roof, mix(0.5, 0.78, roof.terra)))
		.ElseIf(isRole(Role.metal), paint(rgb(0x23272b), 0.42, 0.55))
		.Else(() => {
			const fibre = mx_noise_float(positionWorld.mul(vec3(3, 26, 3)))
				.mul(0.12)
				.add(0.94);
			const oak = mix(rgb(0x7a5534), rgb(0x4a2c1a), craft);
			color.assign(select(isRole(Role.door), rgb(0x5a2b1c), oak).mul(fibre));
			roughness.assign(select(isRole(Role.door), 0.56, 0.68));
		});
	return color;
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
