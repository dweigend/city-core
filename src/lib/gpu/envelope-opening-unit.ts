/**
 * Headless 9-slice unit mesh for framed openings (non-indexed, one role per face).
 * Each vertex stores slice coefficients instead of final coordinates; the vertex shader resolves
 * `u = a·W + k·frame`, `v = a·H + k·frame + s·sill`, `w = f·depth - b·reveal` per instance.
 */

/** Floats per vertex: position 3, normal 3, sliceU 2, sliceV 3, sliceW 3 (front, back, role). */
export const OPENING_VERTEX_STRIDE = 14;

/** Face roles written to `sliceW.z`; each picks the frame, reveal, or glazing palette slot. */
export const OPENING_ROLES = Object.freeze({ frame: 0, reveal: 1, glass: 2 });

/** `u` breaks as `[anchor, frame multiplier]`: outer edge, frame edge, frame edge, outer edge. */
const U_BREAKS = [
	[0, 0],
	[0, 1],
	[1, -1],
	[1, 0]
] as const;

/** `v` breaks as `[anchor, frame multiplier, sill multiplier]`: the bottom slice uses the sill. */
const V_BREAKS = [
	[0, 0, 0],
	[0, 0, 1],
	[1, -1, 0],
	[1, 0, 0]
] as const;

type Level = readonly [front: number, back: number];
const FRONT: Level = [1, 0];
/** Front level collapsing to `WALL` when `sill === 0` to avoid a zero-thickness sill face. */
const FRONT_SILL: Level = [2, 0];
const WALL: Level = [0, 0];
const BACK: Level = [0, 1];

type Corner = readonly [number, number];
const OUTER: readonly Corner[] = [
	[0, 0],
	[3, 0],
	[3, 3],
	[0, 3]
];
const HOLE: readonly Corner[] = [
	[1, 1],
	[1, 2],
	[2, 2],
	[2, 1]
];

/** Appends the unit opening: frame front ring, outer sides, frame/reveal jambs, and glazing. */
export function appendOpeningUnit(out: number[]): void {
	const { frame, reveal, glass } = OPENING_ROLES;
	for (let cell = 0; cell < 9; cell++) {
		if (cell === 4) continue;
		const i = cell % 3;
		const j = Math.floor(cell / 3);
		pushFace(
			out,
			[
				[i, j],
				[i + 1, j],
				[i + 1, j + 1],
				[i, j + 1]
			],
			[FRONT, FRONT, FRONT, FRONT],
			frame
		);
	}
	pushSides(out, OUTER, WALL, FRONT, frame);
	pushSides(out, HOLE, WALL, FRONT, frame, FRONT_SILL);
	pushSides(out, HOLE, BACK, WALL, reveal);
	pushFace(
		out,
		[
			[1, 1],
			[2, 1],
			[2, 2],
			[1, 2]
		],
		[BACK, BACK, BACK, BACK],
		glass
	);
}

function pushSides(
	out: number[],
	ring: readonly Corner[],
	from: Level,
	to: Level,
	role: number,
	sillTo?: Level
): void {
	for (let k = 0; k < ring.length; k++) {
		const a = ring[k];
		const b = ring[(k + 1) % ring.length];
		const end = sillTo && k === 3 ? sillTo : to;
		pushFace(out, [a, b, b, a], [from, from, end, end], role);
	}
}

function pushFace(
	out: number[],
	corners: readonly Corner[],
	levels: readonly Level[],
	role: number
): void {
	const normal = faceNormal(corners, levels);
	for (const k of [0, 1, 2, 0, 2, 3]) pushVertex(out, corners[k], levels[k], role, normal);
}

function faceNormal(corners: readonly Corner[], levels: readonly Level[]): readonly number[] {
	if (levels[0] === levels[2]) return [0, 0, 1];
	const du = Math.sign(corners[1][0] - corners[0][0]);
	const dv = Math.sign(corners[1][1] - corners[0][1]);
	return [dv, -du, 0];
}

function pushVertex(
	out: number[],
	corner: Corner,
	level: Level,
	role: number,
	normal: readonly number[]
): void {
	const [anchorU, frameU] = U_BREAKS[corner[0]];
	const [anchorV, frameV, sillV] = V_BREAKS[corner[1]];
	out.push(anchorU, anchorV, Math.min(1, level[0]) - level[1], ...normal);
	out.push(anchorU, frameU, anchorV, frameV, sillV, level[0], level[1], role);
}
