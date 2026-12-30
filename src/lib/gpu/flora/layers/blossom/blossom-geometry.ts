/** One 210-triangle cluster whose organs morph between bud, open floret and fruit (A9). */

import { Float32BufferAttribute, InstancedBufferGeometry } from 'three/webgpu';
import { AXIS_STALKS, STATIONS } from './cluster-forms.ts';

/** Rim corners per organ, twice as many as on the inner ring. */
const RIM = 8;
const INNER = RIM / 2;
const ORGAN_VERTICES = 1 + INNER + RIM;
const STALKS = STATIONS + AXIS_STALKS;

/**
 * `position` holds shape parameters, not coordinates. On stalks it is `(side, end, 0)`. On organs
 * it is `(cos, sin, ring)` with ring `0` at the pole, `1` halfway and `2` on the rim. Attribute
 * `part` is `(stalk number, is organ)`; the first `STATIONS` stalks lead to the organ of that number.
 */
export function createBlossomGeometry(): InstancedBufferGeometry {
	const stalk = [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0];
	const organ = [0, 0, 0, ...circle(INNER, 1), ...circle(RIM, 2)];
	const stalks = Array.from({ length: STALKS }, (_, i) => i);
	const organs = stalks.slice(0, STATIONS);
	const positions = [...stalks.flatMap(() => stalk), ...organs.flatMap(() => organ)];
	const parts = [
		...stalks.flatMap((part) => Array.from({ length: 4 }, () => [part, 0])),
		...organs.flatMap((part) => Array.from({ length: ORGAN_VERTICES }, () => [part, 1]))
	];
	const indices = [
		...stalks.flatMap((part) => [0, 1, 3, 0, 3, 2].map((corner) => part * 4 + corner)),
		...organs.flatMap((part) => organIndices(STALKS * 4 + part * ORGAN_VERTICES))
	];
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('part', new Float32BufferAttribute(parts.flat(), 2));
	geometry.setIndex(indices);
	return geometry;
}

/** A fan of 4 triangles around the pole and a band of 12 out to the rim. */
function organIndices(pole: number): number[] {
	return Array.from({ length: INNER }, (_, i) => {
		const near = pole + 1 + i;
		const nearNext = pole + 1 + ((i + 1) % INNER);
		const [far, middle, farNext] = [0, 1, 2].map((k) => pole + 1 + INNER + ((i * 2 + k) % RIM));
		return [
			...[pole, near, nearNext],
			...[near, far, middle],
			...[near, middle, nearNext],
			...[nearNext, middle, farNext]
		];
	}).flat();
}

function circle(count: number, ring: number): number[] {
	return Array.from({ length: count }, (_, i) => {
		const angle = (i / count) * Math.PI * 2;
		return [Math.cos(angle), Math.sin(angle), ring];
	}).flat();
}
