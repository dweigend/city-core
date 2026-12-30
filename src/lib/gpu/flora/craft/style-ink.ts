/** Pen drawing over flat paper tones: rim contours, organ outlines and shade hatching (B5). */

import {
	abs,
	Fn,
	float,
	floor,
	fract,
	If,
	mix,
	normalView,
	positionViewDirection,
	positionWorld,
	sin,
	smoothstep,
	vec3
} from 'three/tsl';
import type { Node } from 'three/webgpu';

type Scalar = Node<'float'>;

const PEN = vec3(0.075, 0.07, 0.115);
const PAPER_LIGHT = vec3(1.04, 1.01, 0.93);
/** Cool wash under the hatching. */
const SHADE_WASH = vec3(0.7, 0.75, 0.9);
/** Distance between two strokes in pixels at the start of an octave. */
const STROKE_PIXELS = 2.6;

/** Fragment state that all printed styles read. */
export interface InkInput {
	/** Lit color before styling. */
	readonly lit: Node<'vec3'>;
	/** Surface color without light. */
	readonly pigment: Node<'vec3'>;
	/** `0` in direct sun, `1` in shadow. */
	readonly shade: Scalar;
	/** `1` on outlines that the material supplies. */
	readonly contour: Scalar;
	readonly isRound: boolean;
	/** Share of hatching in [0, 1]. */
	readonly hatch: number;
}

/** Flat sunlit color, a cool wash in the shade and pen strokes that deepen with it. */
export function inkedLight({ pigment, shade, contour, isRound, hatch }: InkInput): Node<'vec3'> {
	const bright = mix(pigment, pigment.mul(1.12).add(0.035), shade.oneMinus()).mul(PAPER_LIGHT);
	const washed = bright.mul(mix(vec3(1), SHADE_WASH, shade));
	const strokes = hatch === 0 ? float(0) : penStrokes(shade).mul(hatch);
	const rim = isRound ? smoothstep(0.72, 0.86, rimWeight()) : float(0);
	return mix(washed, PEN, strokes.mul(0.6).max(rim.max(contour).mul(0.88)));
}

/** `1` where the surface turns away from the viewer. */
export function rimWeight(): Scalar {
	return abs(normalView.dot(positionViewDirection)).oneMinus();
}

/** Diagonal strokes fixed to the world, with a spacing that stays constant on screen. */
function penStrokes(shade: Scalar): Scalar {
	// Derivatives must be taken outside the branch, as WGSL requires.
	const change = positionWorld.fwidth().length().max(1e-4).toVar();
	return Fn(() => {
		const marks = float(0).toVar();
		If(shade.greaterThan(0.35), () => {
			const wave = positionWorld.dot(vec3(1.3, -0.9, 1.1));
			const wobble = sin(wave)
				.add(sin(wave.mul(2.7)))
				.mul(0.018);
			const along = positionWorld.dot(vec3(0.62, 0.86, -0.62)).add(wobble);
			const level = change.mul(STROKE_PIXELS).log2().toVar();
			const position = along.mul(floor(level).negate().exp2()).toVar();
			const fine = stroke(position, shade);
			const coarse = stroke(position.mul(0.5), shade);
			marks.assign(mix(fine, coarse, fract(level)).mul(smoothstep(0.35, 0.85, shade)));
		});
		return marks;
	})();
}

function stroke(value: Scalar, shade: Scalar): Scalar {
	const distance = abs(fract(value).sub(0.5));
	const width = shade.mul(0.08);
	return smoothstep(width, width.add(0.13), distance).oneMinus();
}
