/**
 * Gouache light for all flora: a soft three-step ramp, a cool shade that never turns black and
 * paint-like tinting. All live inputs are uniforms (A8, B5).
 */

import {
	cameraViewMatrix,
	Fn,
	float,
	If,
	max,
	mix,
	mx_noise_float,
	smoothstep,
	varying,
	vec3
} from 'three/tsl';
import {
	Color,
	DataTexture,
	LinearFilter,
	MathUtils,
	MeshToonNodeMaterial,
	type Node,
	RedFormat,
	UnsignedByteType
} from 'three/webgpu';
import type { CraftFinish, CraftUniforms } from './craft-style.ts';
import { pixelWidth } from './motif-ink.ts';

type Scalar = Node<'float'>;
type Pigment = Node<'vec3'>;

const RAMP_TEXELS = 64;
/** Share of direct sun on surfaces that face away from the light and that it grazes. */
const SUN_STEPS = { shade: 0.08, half: 0.6 } as const;
const COOL_SHADE = vec3(0.68, 0.79, 0.94);
/** Gain of sunlit paint; all channels stay at or above one. */
const WARM_LIGHT = vec3(1.2, 1.11, 1);
const DRY_STREAK = vec3(1.34, 1.28, 1.12);
const POOLED = vec3(0.7, 0.74, 0.82);
const SKY_FILL = vec3(0.13, 0.155, 0.19);
/** Curved body with sparse hatching. */
const DEFAULT_FINISH: CraftFinish = { isRound: true, hatch: 0.35 };

/** Paint of one organ. Everything but the pigment is a factor in [0, 1]. */
export interface GouachePaint {
	/** Linear RGB body color. */
	readonly pigment: Pigment;
	/** `0` in the creases at the attachment, `1` on the sunlit crown. */
	readonly crown: Scalar;
	/** `1` on the silhouette, where wet pigment pools. */
	readonly edge?: Scalar;
	/** Surface coordinates in brush widths. Adds dry-brush streaks on the crown. */
	readonly brush?: Node<'vec2'>;
}

/** Shared by all gouache materials and never disposed: 64 bytes for the life of the page. */
const lightRamp = createLightRamp();

/** Lit material with the shared light ramp and shadow lookup. The caller disposes it. */
export function createGouacheMaterial(
	craft: CraftUniforms,
	parameters?: ConstructorParameters<typeof MeshToonNodeMaterial>[0]
): MeshToonNodeMaterial {
	const material = new MeshToonNodeMaterial(parameters);
	material.gradientMap = lightRamp;
	material.receivedShadowPositionNode = craft.shadowReceiver.positionNode();
	return material;
}

/** Assigns the paint, the sky fill that keeps its shade side luminous, and the live style. */
export function applyGouache(
	material: MeshToonNodeMaterial,
	craft: CraftUniforms,
	paint: GouachePaint,
	finish = DEFAULT_FINISH
): void {
	const painted = gouachePigment(paint, craft.abstraction).toVar();
	material.colorNode = painted;
	material.emissiveNode = painted.mul(SKY_FILL);
	material.outputNode = craft.output(finish);
}

/** Interpolates a world normal and turns it into the view space that `normalNode` expects. */
export function viewNormal(normal: Node<'vec3'>): Node<'vec3'> {
	return varying(normal).normalize().transformDirection(cameraViewMatrix);
}

/** Linear RGB constant of a 24-bit sRGB color. */
export function ink(hex: number): Pigment {
	return vec3(...new Color(hex).toArray());
}

/** Body color between cool creases and a warm crown, in soft steps that `abstraction` hardens. */
function gouachePigment(
	{ pigment, crown, edge = float(0), brush }: GouachePaint,
	abstraction: Scalar
): Pigment {
	const soft = smoothstep(0.02, 0.98, crown);
	const steps = smoothstep(0.24, 0.32, crown)
		.add(smoothstep(0.6, 0.68, crown))
		.mul(0.5);
	// Taking the brighter of both keeps the graphic version from darkening anywhere.
	const tone = mix(soft, max(soft, steps), abstraction);
	const body = pigment.mul(mix(COOL_SHADE, WARM_LIGHT, tone));
	const pooled = mix(vec3(1), POOLED, smoothstep(0.78, 1, edge).mul(0.6));
	return brush ? dryBrush(body, brush, crown).mul(pooled) : body.mul(pooled);
}

/** Broken pale streaks where a nearly dry brush skips over the sunlit crown. */
function dryBrush(body: Pigment, brush: Node<'vec2'>, crown: Scalar): Pigment {
	const visible = smoothstep(0.25, 0.9, pixelWidth(brush)).oneMinus();
	const weight = smoothstep(0.45, 0.95, crown).mul(visible).toVar();
	const streak = Fn(() => {
		const amount = float(0).toVar();
		If(weight.greaterThan(0), () => {
			amount.assign(smoothstep(0.12, 0.4, mx_noise_float(brush)).mul(weight));
		});
		return amount;
	})();
	return body.mul(mix(vec3(1), DRY_STREAK, streak));
}

function createLightRamp(): DataTexture {
	const { shade, half } = SUN_STEPS;
	const texels = Uint8Array.from({ length: RAMP_TEXELS }, (_, i) => {
		const facing = ((i + 0.5) / RAMP_TEXELS) * 2 - 1;
		const grazing = shade + (half - shade) * MathUtils.smoothstep(facing, 0, 0.2);
		return Math.round(255 * (grazing + (1 - half) * MathUtils.smoothstep(facing, 0.42, 0.66)));
	});
	const ramp = new DataTexture(texels, RAMP_TEXELS, 1, RedFormat, UnsignedByteType);
	ramp.magFilter = LinearFilter;
	ramp.minFilter = LinearFilter;
	ramp.unpackAlignment = 1;
	ramp.needsUpdate = true;
	return ramp;
}
