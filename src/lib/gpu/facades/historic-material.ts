/** TSL shading of the historic facade grammar: all eleven roles, glazing and live A8 uniforms. */

import * as tsl from 'three/tsl';
import { FrontSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import { grammars, type HistoricParams, MaterialRole as Role } from '../../sim/grammars/index.ts';
import type { EnvelopeOverrides } from './facade-overrides.ts';
import * as shading from './facade-shading.ts';
import { distantCell } from './historic-distant.ts';
import { glazing } from './historic-glass.ts';
import { masonry, pixelWidths, rgb, roofing } from './historic-masonry.ts';

type Scalar = Node<'float'>;

const { attribute, Fn, If, mix, property, select, uniform, vec3 } = tsl;
const { isRole, meta, write } = shading;
const { defaults, extract } = grammars.historic;

/**
 * Opaque and glass materials of one historic Envelope or `EnvelopeSet` prototype. `warmth`,
 * `banding`, `gable`, `craft` and `detail` are live uniforms: changing them never touches CPU
 * data or vertex buffers (A8). Walls are front-side only and the glazing is opaque.
 */
export class HistoricShading implements shading.FacadeShading {
	readonly warmth = uniform(defaults.warmth);
	readonly banding = uniform(defaults.banding);
	readonly gable = uniform(defaults.gable);
	readonly craft = uniform(defaults.craft);
	readonly detail = uniform(defaults.detailLevel);
	/** `override - authored` warmth, added to per-instance warmth while an override is set. */
	readonly warmthShift = uniform(0);
	readonly opaque: MeshStandardNodeMaterial;
	/** Instanced glazing shares the relief material and its role branch. */
	readonly glass: MeshStandardNodeMaterial;
	private authored: Readonly<HistoricParams> = defaults;
	private disposed = false;

	/**
	 * Creates the relief material with independent uniforms per prototype.
	 *
	 * @param instanced - Read `instanceTone` per instance and shade `Role.glass` in `opaque`,
	 * so one instanced draw covers relief and glazing.
	 */
	constructor(instanced = false) {
		const placed = attribute<'float'>(shading.INSTANCE_TONE, 'float');
		const warmth = instanced
			? select(placed.lessThan(0), this.warmth, placed.add(this.warmthShift).clamp())
			: this.warmth;
		this.opaque = createOpaque(this, warmth);
		this.glass = instanced ? this.opaque : createGlass();
	}

	/** Validates and keeps the authored coordinates; uniforms follow on the next `track()`. */
	setValues(params: EnvelopeAttributes): void {
		this.authored = extract(params);
	}

	/** Writes the uniforms; a non-null override replaces the authored value. */
	track(overrides: Readonly<EnvelopeOverrides>): void {
		const { warmth, banding, gable, craft, detailLevel } = this.authored;
		this.warmth.value = overrides.warmth ?? warmth;
		this.warmthShift.value = this.warmth.value - warmth;
		this.banding.value = banding;
		this.gable.value = gable;
		this.craft.value = craft;
		this.detail.value = detailLevel;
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
	const { material, channels } = shading.createChannelMaterial();
	material.colorNode = Fn(() => {
		const pixels = pixelWidths();
		const tint = warmth.toVar();
		const tones = masonry(tint, look.banding, pixels.wall);
		write(channels, { emission: vec3(0), roughness: 0.9, metalness: 0 });
		If(isRole(Role.glass), () => write(channels, glazing()))
			.ElseIf(isRole(Role.distant), () => {
				write(channels, { color: distantCell(tones, look.detail, pixels.cell) });
			})
			.Else(() => {
				const roof = roofing(tint, look.banding, look.gable, pixels);
				const albedo = relief(look.craft, tones, roof, channels);
				write(channels, { color: albedo.mul(meta.y.add(1)).mul(mix(0.62, 1, meta.w)) });
			});
		return channels.color;
	})();
	return material;
}

/** TSL evaluates each surface expression only in the branch that assigns it. */
function relief(
	craft: Scalar,
	tones: ReturnType<typeof masonry>,
	roof: ReturnType<typeof roofing>,
	surface: ReturnType<typeof shading.createChannelMaterial>['channels']
): Node<'vec3'> {
	const channels = { ...surface, color: property('vec3') };
	const paint =
		(color: Node<'vec3'>, roughness: Scalar | number = 0.9, metalness = 0) =>
		() =>
			write(channels, { color, roughness, metalness });
	If(isRole(Role.wall), paint(tones.wall))
		.ElseIf(isRole(Role.trim), paint(tones.trim, 0.74))
		.ElseIf(isRole(Role.accent), paint(tones.accent))
		.ElseIf(isRole(Role.plinth), paint(tones.plinth))
		.ElseIf(isRole(Role.spandrel), paint(tones.spandrel))
		.ElseIf(isRole(Role.roof), paint(roof.roof, mix(0.5, 0.78, roof.terra)))
		.ElseIf(isRole(Role.metal), paint(rgb(0x23272b), 0.42, 0.55))
		.Else(() => {
			const grain = tsl.mx_noise_float(tsl.positionWorld.mul(vec3(3, 26, 3)));
			const oak = mix(rgb(0x7a5534), rgb(0x4a2c1a), craft);
			const wood = select(isRole(Role.door), rgb(0x5a2b1c), oak);
			const roughness = select(isRole(Role.door), 0.56, 0.68);
			write(channels, { color: wood.mul(grain.mul(0.12).add(0.94)), roughness });
		});
	return channels.color;
}

/** Opaque panes of the separate glass stream of a single facade draw. */
function createGlass(): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({ side: FrontSide });
	const glass = glazing();
	material.colorNode = glass.color;
	material.emissiveNode = glass.emission;
	material.roughnessNode = glass.roughness;
	material.metalnessNode = glass.metalness;
	return material;
}
