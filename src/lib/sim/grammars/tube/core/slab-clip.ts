/** Clips a line against axis-aligned slabs. */

/** One axis of a line with the slab that bounds it. */
export type Slab = readonly [from: number, step: number, low: number, high: number];

/** Part of the line `from + t × step` with `0 ≤ t ≤ limit` inside all slabs; empty if near ≥ far. */
export function clipLine(slabs: readonly Slab[], limit: number): [near: number, far: number] {
	let [near, far] = [0, limit];
	for (const [from, step, low, high] of slabs) {
		const isParallel = Math.abs(step) < 1e-9;
		if (isParallel && (from <= low || from >= high)) return [0, 0];
		if (isParallel) continue;
		const [a, b] = [(low - from) / step, (high - from) / step];
		near = Math.max(near, Math.min(a, b));
		far = Math.min(far, Math.max(a, b));
	}
	return [near, far];
}
