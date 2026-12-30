/**
 * Two-ink motifs printed on leaves, cushions and crowns. Strokes are antialiased in screen space
 * and fade out before a motif cell shrinks to a few pixels (B5).
 */

import {
	abs,
	cos,
	Fn,
	float,
	floor,
	fract,
	fwidth,
	hash,
	If,
	length,
	max,
	mix,
	mod,
	sin,
	smoothstep,
	vec2,
	vec3
} from 'three/tsl';
import type { Node } from 'three/webgpu';

type Scalar = Node<'float'>;

/** Name of a printed surface pattern. */
export type Motif = 'scales' | 'seeds' | 'rings' | 'dots';

/** Motif cells per pixel at which strokes start to fade and are gone. */
const FADE = { start: 0.22, end: 0.6 } as const;
/** Pale second ink of the motif, linear RGB. */
const PAPER_INK = vec3(0.94, 0.86, 0.46);

/** Signed distances to the strokes, in motif cells. */
const strokes: Readonly<Record<Motif, (at: Node<'vec2'>) => Scalar>> = {
	scales,
	seeds,
	rings,
	dots
};

/** Stroke coverage in [0, 1] at `at`, measured in motif cells. `rings` centers on the origin. */
export function motifMask(motif: Motif, at: Node<'vec2'>): Scalar {
	const width = pixelWidth(at).toVar();
	return Fn(() => {
		const mask = float(0).toVar();
		If(width.lessThan(FADE.end), () => {
			const coverage = smoothstep(width.negate(), width, strokes[motif](at)).oneMinus();
			mask.assign(coverage.mul(smoothstep(FADE.start, FADE.end, width).oneMinus()));
		});
		return mask;
	})();
}

/** Prints a mask in the pale second ink, boldly in the riso look. Never darker than `pigment`. */
export function printMotif(
	pigment: Node<'vec3'>,
	mask: Scalar,
	{ abstraction, riso }: Record<'abstraction' | 'riso', Scalar>
): Node<'vec3'> {
	const boldness = max(abstraction, riso);
	const secondInk = mix(pigment, max(pigment, PAPER_INK), riso.mul(0.5).add(0.2));
	return mix(pigment, secondInk, mask.mul(boldness.mul(0.72).add(0.28)));
}

/** Largest change of `at` across one pixel, never zero. */
export function pixelWidth(at: Node<'vec2'>): Scalar {
	const change = fwidth(at);
	return max(change.x, change.y).max(1e-4);
}

/** Brick-offset cell with its local position in [-0.5, 0.5] and one stable random value. */
function brick(at: Node<'vec2'>) {
	const shifted = vec2(at.x.add(mod(floor(at.y), 2).mul(0.5)), at.y).toVar();
	const cell = floor(shifted).add(512);
	return { local: fract(shifted).sub(0.5), random: hash(cell.x.mul(1021).add(cell.y)) };
}

function scales(at: Node<'vec2'>): Scalar {
	const row = at.y.mul(2);
	const x = fract(at.x.add(mod(floor(row), 2).mul(0.5))).sub(0.5);
	return abs(length(vec2(x, fract(row).mul(0.5))).sub(0.4)).sub(0.07);
}

function rings(at: Node<'vec2'>): Scalar {
	const wobble = sin(at.x.mul(1.7)).mul(sin(at.y.mul(1.9)));
	return abs(fract(length(at).add(wobble.mul(0.12))).sub(0.5)).sub(0.2);
}

function dots(at: Node<'vec2'>): Scalar {
	const { local, random } = brick(at);
	return length(local).sub(random.mul(0.1).add(0.2));
}

function seeds(at: Node<'vec2'>): Scalar {
	const { local, random } = brick(at);
	const angle = random.sub(0.5).mul(1.3).toVar();
	const [c, s] = [cos(angle), sin(angle)];
	const across = local.x.mul(c).sub(local.y.mul(s));
	const along = local.x.mul(s).add(local.y.mul(c));
	return length(vec2(across, max(abs(along).sub(0.17), 0))).sub(0.1);
}
