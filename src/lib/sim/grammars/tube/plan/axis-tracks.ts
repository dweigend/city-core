/** Curves on which the public sliders move the inner axes of the solver. */

import { mix } from '../core/vector-math.ts';

/** Values of one inner axis along a slider, linear between the stops. */
export type Track = readonly (readonly [at: number, value: number])[];

/** Posts fill the bays first; beyond a full cage the braces grow over several storeys. */
export const FRAME_TRACKS = {
	posts: [
		[0, 0],
		[0.6, 0.8],
		[1, 1]
	],
	reach: [
		[0.72, 0],
		[1, 1]
	],
	share: [
		[0, 0.2],
		[0.6, 0.62],
		[1, 1]
	]
} as const satisfies Record<string, Track>;

/** Few risers, then many separate networks, then the same flow in few heavy trunks. */
export const DUCT_TRACKS = {
	expose: [
		[0, 0],
		[0.15, 0.15],
		[0.3, 0.38],
		[0.6, 0.9],
		[0.8, 0.86],
		[1, 0.58]
	],
	gather: [
		[0.3, 0.62],
		[0.6, 0.1],
		[0.68, 0.28],
		[0.82, 0.62],
		[1, 0.9]
	],
	scale: [
		[0, 0.95],
		[0.6, 1],
		[0.68, 0.92],
		[0.82, 1.13],
		[1, 1.18]
	]
} as const satisfies Record<string, Track>;

/** Glass, milky flutes, folded pleats and nearly flat solid panels. */
export const SKIN_TRACKS = {
	relief: [
		[0, 0],
		[0.45, 0.55],
		[0.8, 0.35],
		[1, 0.14]
	],
	fold: [
		[0.5, 0],
		[0.76, 1],
		[0.86, 1],
		[1, 0.8]
	],
	opacity: [
		[0, 0.02],
		[0.08, 0.03],
		[0.45, 0.5],
		[0.78, 1]
	]
} as const satisfies Record<string, Track>;

/** Compact drums come in groups, stairs in pairs, escalators alone. */
export const TRANSIT_TRACKS = {
	amount: [
		[0, 0],
		[0.3, 0.55],
		[0.65, 0.3],
		[1, 0.18]
	],
	run: [
		[0.36, 0],
		[0.65, 0.5],
		[1, 1]
	]
} as const satisfies Record<string, Track>;

/** The roof speaks first, rooms follow. */
export const CANTILEVER_TRACKS = {
	crown: [
		[0, 0.3],
		[0.2, 0.55],
		[0.35, 0.68],
		[1, 0.82]
	],
	infill: [
		[0.38, 0],
		[0.9, 0.85],
		[1, 0.95]
	]
} as const satisfies Record<string, Track>;

/** Value of a track at `at`, constant beyond its ends. */
export function follow(track: Track, at: number): number {
	const next = track.findIndex(([stop]) => stop >= at);
	if (next < 0) return track[track.length - 1][1];
	if (next === 0) return track[0][1];
	const [[from, low], [to, high]] = [track[next - 1], track[next]];
	return mix(low, high, (at - from) / (to - from));
}
