/** Paper tooth, the two-ink riso print and the sun-soaked solarpunk grade (B5). */

import {
	cos,
	Fn,
	float,
	floor,
	hash,
	If,
	mix,
	mx_noise_float,
	positionWorld,
	screenCoordinate,
	sin,
	smoothstep,
	vec2,
	vec3
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { type InkInput, rimWeight } from './style-ink.ts';

type Scalar = Node<'float'>;
type Pigment = Node<'vec3'>;

/** Overprinted second ink of the riso shade, and the paper that salt exposes. */
const NIGHT_INK = vec3(0.055, 0.09, 0.3);
const RISO_PAPER = vec3(0.92, 0.85, 0.7);
/** Halftone cell in pixels and its screen angle in radians. */
const HALFTONE = { pixels: 4.6, angle: 0.4 } as const;

/** Zero-mean grain in [-0.5, 0.5]. It lies on the sheet, so moving leaves do not flicker. */
export function paperTooth(): Scalar {
	const cell = floor(screenCoordinate.xy.div(1.5));
	return hash(cell.x.add(cell.y.mul(4099))).sub(0.5);
}

/** Saturated flat ink, a halftone night ink in the shade, tooth and horizontal salt skips. */
export function risoLight({ pigment, shade, contour, hatch }: InkInput): Pigment {
	const flat = vivid(pigment, 1.42).mul(1.12).add(0.018);
	const wash = mix(flat, flat.mul(vec3(0.6, 0.66, 0.92)), shade.mul(0.85));
	const overprint = hatch === 0 ? float(0) : halftone(shade).mul(hatch * 0.5);
	const inked = mix(wash, NIGHT_INK, overprint.max(contour.mul(0.55)));
	const grained = inked.mul(paperTooth().mul(0.24).add(1));
	return mix(grained, RISO_PAPER, saltAbrasion().mul(0.5));
}

/** Warm light, luminous teal shade and leaf-green light that wraps around curved bodies. */
export function sunlitCraft({ lit, pigment, shade, isRound }: InkInput): Pigment {
	const lively = vivid(lit, 1.26);
	const warm = lively.mul(mix(vec3(1.12, 1.06, 0.93), vec3(0.94, 1.08, 1.1), shade));
	const glow = isRound ? smoothstep(0.45, 1, rimWeight()).mul(0.42) : float(0);
	const translucent = vivid(pigment, 1.5).mul(vec3(0.95, 1.12, 0.7));
	return warm.add(translucent.mul(glow));
}

/** Pushes a color away from its gray by `amount` without negative channels. */
function vivid(rgb: Pigment, amount: number): Pigment {
	const gray = rgb.dot(vec3(0.2126, 0.7152, 0.0722));
	return mix(vec3(gray), rgb, amount).max(0);
}

/** Dot screen whose dots grow with the shade. */
function halftone(shade: Scalar): Scalar {
	const [c, s] = [Math.cos(HALFTONE.angle), Math.sin(HALFTONE.angle)];
	const { x, y } = screenCoordinate.xy;
	const turned = vec2(x.mul(c).sub(y.mul(s)), x.mul(s).add(y.mul(c)));
	const phase = turned.mul((Math.PI * 2) / HALFTONE.pixels);
	const dot = cos(phase.x).add(sin(phase.y)).mul(0.25).add(0.5);
	return smoothstep(0, 0.22, dot.sub(shade.mul(0.62).oneMinus()));
}

/** Clustered horizontal skips of the ink film in [0, 1], fixed to the world. */
function saltAbrasion(): Scalar {
	const across = positionWorld.x.add(positionWorld.z);
	const thin = sin(across.mul(0.7)).mul(cos(positionWorld.y.mul(1.3).add(across.mul(0.31))));
	const visible = smoothstep(0.02, 0.07, positionWorld.fwidth().length()).oneMinus().toVar();
	return Fn(() => {
		const amount = float(0).toVar();
		If(visible.greaterThan(0).and(thin.greaterThan(0.05)), () => {
			const streaks = mx_noise_float(vec2(across.mul(2.1), positionWorld.y.mul(17)));
			const skip = smoothstep(0.05, 0.4, thin).mul(smoothstep(0.24, 0.42, streaks));
			amount.assign(skip.mul(visible));
		});
		return amount;
	})();
}
