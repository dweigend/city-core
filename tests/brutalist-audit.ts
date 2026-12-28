/** Builds Brutalist volumes and audits their budgets, party planes and closed edges. */

import { expect } from 'bun:test';
import {
	Envelope,
	type FacadeLod,
	type FacadeMesh,
	grammars,
	MaterialRole,
	type Vec2,
	type VolumeInput
} from '#lib';

type EdgeRole = 'street' | 'party' | 'side' | 'court';

const { brutalist } = grammars;
const block = { width: 14, depth: 14, height: 17 };
const budgets = { 0: [60000, 48000], 1: [20000, 14000], 2: [3200, 1600] } as const;
const attached = ['street', 'party', 'side', 'party'] as const;
const courtyard = ['street', 'court', 'court', 'court', ...attached] as const;

/** Standard drum, attached party block and extended volume fixtures shared across tests. */
export const cylinder = { shape: 'cylinder', radius: 11, height: 23.8, segments: 48 } as const;
export const { ring: circle } = new Envelope({ volume: cylinder }).volume.tiers[0];
export const partyVolume = tier('-5,5 5,5 5,-5 -5,-5', 0, 17, attached);
export const extended: readonly VolumeInput[] = [
	{
		tiers: [
			tier('-6,10 6,10 6,-10 -6,-10', 0, 10.2, attached),
			tier('-6,7 6,7 6,-7 -6,-7', 10.2, 20.4, attached),
			tier('-4,4 4,4 4,-4 -4,-4', 20.4, 31)
		]
	},
	{ tiers: [tier('-15,12 15,12 15,-12 -15,-12', 0, 8), { ring: circle, bottomY: 8, topY: 44 }] },
	tier('-15,11 -5,11 -5,-2 5,-2 5,11 15,11 15,-11 -15,-11', 0, 17, courtyard),
	tier('-14,12 14,12 14,-12 -14,-12 -14,-3 4,-3 4,3 -14,3', 0, 17),
	tier('-11,8 11,8 0,-10', 0, 17, ['street', 'party', 'side']),
	tier('-12,8 12,8 7,-8 -7,-8', 0, 17, attached),
	{ shape: 'prism', sides: 5, radius: 11, height: 17 },
	{ shape: 'pyramid', width: 24, depth: 18, height: 20 },
	{ shape: 'pyramid', width: 24, depth: 18, height: 20, topScale: 0.4 },
	{ shape: 'pyramid', sides: 48, width: 24, depth: 24, height: 24 },
	{ shape: 'sphere', radius: 11, segments: 48, rings: 24 }
];

/** Builds the preset of a system with a patch, by default at LOD 0 on a plain block. */
export function variant(
	system: string,
	patch: object,
	volume: VolumeInput = block,
	{
		lod = 0,
		...site
	}: { lod?: FacadeLod; name?: string; datum?: number; floorHeight?: number } = {}
): FacadeMesh {
	const design = { ...brutalist.presets[system as 'cobogo'], ...patch };
	return brutalist.build(new Envelope({ volume, ...site, ...brutalist.resolve(design) }), { lod });
}

/** Expects every LOD of a design to keep its budget and party planes, and its shell to close. */
export function checkVolume(
	volume: VolumeInput,
	preset: Partial<typeof brutalist.defaults>,
	closed: boolean | 'manifold' = false
): void {
	const envelope = new Envelope({ volume, ...brutalist.resolve(preset) });
	for (const lod of [0, 1, 2] as const) {
		const mesh = brutalist.build(envelope, { lod });
		const { vertices, triangles } = mesh.stats;
		expect(vertices).toBeGreaterThan(0);
		expect(vertices).toBeLessThanOrEqual(budgets[lod][0]);
		expect(triangles).toBeLessThanOrEqual(budgets[lod][1]);
		expect(partyOverhang(envelope, mesh)).toBeLessThanOrEqual(0);
		if (closed) expect(openEdges(mesh, closed === 'manifold')).toBe(0);
	}
}

/** Greatest distance in meters by which any vertex lies outside a party plane. */
function partyOverhang({ volume }: Envelope, { opaque, glass }: FacadeMesh): number {
	const overhangs = volume.tiers.flatMap(({ ring, edgeRoles }) =>
		ring.flatMap((start, i) => {
			if (edgeRoles?.[i] !== 'party') return [];
			const end = ring[(i + 1) % ring.length];
			return [opaque, glass].map(({ positions }) => overhang(positions, start, end));
		})
	);
	return Math.max(...overhangs);
}

function overhang(positions: Float32Array, [x, z]: Vec2, [endX, endZ]: Vec2): number {
	let area = Number.NEGATIVE_INFINITY;
	for (let i = 0; i < positions.length; i += 3) {
		area = Math.max(area, (positions[i + 2] - z) * (endX - x) - (positions[i] - x) * (endZ - z));
	}
	return area / Math.hypot(endX - x, endZ - z);
}

/** Counts welded edges whose directions do not cancel, or that more than two `manifold` faces share. */
function openEdges({ opaque, glass }: FacadeMesh, manifold: boolean): number {
	const weld = welder(0.00002);
	const balance = new Map<string, number>();
	const uses = new Map<string, number>();
	for (const { positions, indices } of [opaque, glass]) {
		const ids = Array.from({ length: positions.length / 3 }, (_, i) =>
			weld(positions.subarray(i * 3, i * 3 + 3))
		);
		for (let i = 0; i < indices.length; i++) {
			const from = ids[indices[i]];
			const to = ids[indices[i % 3 === 2 ? i - 2 : i + 1]];
			const edge = from < to ? `${from}/${to}` : `${to}/${from}`;
			balance.set(edge, (balance.get(edge) ?? 0) + Math.sign(to - from));
			uses.set(edge, (uses.get(edge) ?? 0) + 1);
		}
	}
	const isOpen = ([edge, count]: [string, number]) =>
		count !== 0 || (manifold && uses.get(edge) !== 2);
	return [...balance].filter(isOpen).length;
}

/** Numbers points by the filled cells, so that all points within a tolerance share one id. */
function welder(tolerance: number): (point: Float32Array) => number {
	const cells = new Map<string, number>();
	const corners = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2]);
	return (point) => {
		const keys = corners.map((corner) =>
			corner.map((side, axis) => Math.floor(point[axis] / tolerance / 4 + side - 0.5)).join()
		);
		const id = keys.map((key) => cells.get(key)).find((known) => known !== undefined) ?? cells.size;
		for (const key of keys) if (!cells.has(key)) cells.set(key, id);
		return id;
	};
}

/** Counts the connected parts of the concrete front in the plane `z`. */
export function frontParts({ opaque }: FacadeMesh, z: number): number {
	const { positions, indices } = opaque;
	const weld = welder(0.00002);
	const parts = new Map<number, number>();
	const root = (id: number): number => {
		const parent = parts.get(id) ?? id;
		return parent === id ? id : root(parent);
	};
	for (let i = 0; i < indices.length; i += 3) {
		const corners = [...indices.subarray(i, i + 3)].map((id) =>
			positions.subarray(id * 3, id * 3 + 3)
		);
		if (corners.some((corner) => Math.abs(corner[2] - z) > 0.0001)) continue;
		const [first, ...others] = corners.map(weld).map(root);
		parts.set(first, first);
		for (const other of others) parts.set(root(other), root(first));
	}
	return [...parts.keys()].filter((id) => root(id) === id).length;
}

const defaultFloor = new Envelope({ volume: block }).floorHeight;

/** Counts glass triangles of both streams whose vertical span crosses a storey slab level. */
export function slabCrossings(
	mesh: FacadeMesh,
	{ datum = 0, floorHeight = defaultFloor } = {}
): number {
	const crosses = (ys: readonly number[]) => {
		const low = Math.min(...ys);
		const level = datum + (Math.floor((low - datum) / floorHeight) + 1) * floorHeight;
		return level > low + 1e-4 && level < Math.max(...ys) - 1e-4;
	};
	return [mesh.opaque, mesh.glass].reduce((sum, { positions, matMeta, indices }) => {
		const faces = Array.from({ length: indices.length / 3 }, (_, i) => [
			...indices.subarray(i * 3, i * 3 + 3)
		]);
		const panes = faces.filter(([first]) => matMeta[first * 4] === MaterialRole.glass);
		return sum + panes.filter((face) => crosses(face.map((id) => positions[id * 3 + 1]))).length;
	}, 0);
}

/** Greatest distance in meters by which the splay of a Cobogo design moves a glass vertex. */
export function splayShift(patch: object, volume?: VolumeInput): number {
	const [glass, straight] = [patch, { ...patch, splay: 0 }].map(
		(design) => variant('cobogo', design, volume).glass.positions
	);
	if (glass.length !== straight.length) return Infinity;
	const deltas = glass.map((value, i) => value - straight[i]);
	const at = (i: number) => Math.hypot(...deltas.subarray(i * 3, i * 3 + 3));
	return Math.max(...Array.from({ length: deltas.length / 3 }, (_, i) => at(i)));
}

/** Hashes every buffer of both streams. */
export function meshHash(mesh: FacadeMesh): bigint[] {
	return [mesh.opaque, mesh.glass].flatMap(({ positions, normals, uvs, matMeta, indices }) =>
		[positions, normals, uvs, matMeta, indices].map((buffer) => BigInt(Bun.hash(buffer)))
	);
}

/** Builds one vertical tier from `x,z` pairs in meters. */
export function tier(
	outline: string,
	bottomY: number,
	topY: number,
	edgeRoles?: readonly EdgeRole[]
) {
	const ring = outline.split(' ').map((pair) => pair.split(',').map(Number) as [number, number]);
	return { ring, bottomY, topY, ...(edgeRoles && { edgeRoles }) };
}
