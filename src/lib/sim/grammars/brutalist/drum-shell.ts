/** Validates the periodic drum chart and closes its cast base and parapet. */
import type { Vector2 } from 'three/src/math/Vector2.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { type FoldBounds, radialNormal, type WallFrame, wallPoint } from './brutalist-frame.ts';
import { ARRIS, DOWN, PLINTH, patch, WALL } from './brutalist-patch.ts';
import { STRAIGHT } from './brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';
import type { BrutalistWriter, SurfacePoint, SurfaceStyle } from './brutalist-writer.ts';
import { roofDeck } from './monolith-roof.ts';

const MIN_SEGMENTS = 25;
const RADIAL_TOLERANCE = 1e-7;
const MIN_TANGENT_DOT = Math.cos(Math.PI / 12);
const QUAD = [
	[0, 1, 2],
	[0, 2, 3]
] as const;

/** A single circular chart in arc-length meters with a seam at the first authored station. */
export type DrumFrame = WallFrame & Required<Pick<WallFrame, 'circle'>>;

/** Recognizes a vertical round tier; other tiers proceed to straight walls. */
export function drumFrame({ volume, walls }: BrutalistTier): DrumFrame | undefined {
	const { ring, bottomY, profile, openTop } = volume;
	const segments = ring.length;
	if (profile || openTop || segments < MIN_SEGMENTS) return;
	if (walls.length !== segments || walls.some(({ w }) => Math.abs(w[1]) >= 1e-8)) return;
	const x = ring.reduce((sum, point) => sum + point[0], 0) / segments;
	const z = ring.reduce((sum, point) => sum + point[1], 0) / segments;
	const center = new Vector3(x, bottomY, z);
	const origin = new Vector3(ring[0][0], bottomY, ring[0][1]);
	const radius = origin.distanceTo(center);
	if (!ring.every((point, i) => regularArc(point, ring[(i + 1) % segments], center, radius)))
		return;
	if (walls.some(({ context }) => context.edgeRole === 'party')) {
		throw new RangeError('Brutalist circular drum cannot have a party wall');
	}
	const normal = origin.clone().sub(center).divideScalar(radius);
	return {
		key: walls[0].context.wallKey,
		origin,
		normal,
		along: new Vector3(normal.z, 0, -normal.x),
		width: 2 * Math.PI * radius,
		reach: radius,
		clearance: radius,
		circle: { center, radius },
		party: false,
		start: STRAIGHT,
		end: STRAIGHT
	};
}

function regularArc(
	[x, z]: readonly number[],
	[nextX, nextZ]: readonly number[],
	center: Vector3,
	radius: number
): boolean {
	const dx = x - center.x;
	const dz = z - center.z;
	const otherX = nextX - center.x;
	const otherZ = nextZ - center.z;
	const distance = Math.hypot(dx, dz);
	return (
		Math.abs(distance - radius) < RADIAL_TOLERANCE &&
		dx * otherX + dz * otherZ > distance * Math.hypot(otherX, otherZ) * MIN_TANGENT_DOT
	);
}

/** Closes the ground and the top of a periodic wall, with a parapet and cores unless covered. */
export function drumCaps(
	writer: BrutalistWriter,
	frame: DrumFrame,
	{ height, head }: FoldBounds,
	ground: readonly SurfacePoint[],
	body: readonly SurfacePoint[],
	inset: number,
	{ cores, covered }: Pick<TierDesign, 'cores' | 'covered'>
): void {
	const { center, radius } = frame.circle;
	const lip = Math.min(0.075, (height - head) * 0.1, radius * 0.025);
	const wall = Math.min(0.48, radius * 0.14);
	const deck = height - Math.min(0.64, (height - head) * 0.55);
	const rows = [
		[height - lip, inset],
		[height, inset + lip]
	];
	if (!covered) rows.push([height, inset + wall], [deck, inset + wall + lip]);
	let last = body;
	for (const [y, depth] of rows) {
		const row = body.map(({ u }) => wallPoint(frame, u, y, depth));
		drumBand(writer, frame, last, row, ARRIS);
		last = row;
	}
	patch(writer, ground.slice(0, -1), [], DOWN, PLINTH);
	const half = (radius - inset - wall - lip) * 0.6;
	const origin = center
		.clone()
		.addScaledVector(frame.along, -half)
		.addScaledVector(frame.normal, half);
	roofDeck(
		writer,
		{ ...frame, origin, circle: undefined, width: 2 * half, reach: 2 * half },
		last.slice(0, -1),
		{ y: covered ? height : deck, margin: 0, heights: [3.65, 3.05].slice(0, cores) }
	);
}

/** Joins equal circular rings with transported normals, including the duplicated UV seam station. */
export function drumBand(
	writer: BrutalistWriter,
	frame: DrumFrame,
	low: readonly SurfacePoint[],
	high: readonly SurfacePoint[],
	style: SurfaceStyle = WALL
): void {
	const dy = high[0].point.y - low[0].point.y;
	const dr = high[0].point.clone().sub(low[0].point).dot(frame.normal);
	const length = Math.hypot(dy, dr);
	const normals = low.map(({ u }) =>
		radialNormal(frame, u)
			.multiplyScalar(dy / length)
			.setY(-dr / length)
	);
	for (let i = 1; i < low.length; i++) {
		const corners = [normals[i - 1], normals[i], normals[i], normals[i - 1]];
		writer.face([low[i - 1], low[i], high[i], high[i - 1]], QUAD, corners[0], style, corners);
	}
}

/** Joins an outer curtain edge to the sampled field, carrying its analytic normals. */
export function curtainCollar(
	writer: BrutalistWriter,
	frame: WallFrame,
	ends: readonly [SurfacePoint, SurfacePoint],
	edge: readonly (SurfacePoint & { readonly normal: Vector3 })[]
): void {
	const mid = 2 + Math.floor(edge.length / 2);
	const faces = [[0, 1, mid]];
	for (let i = 3; i < edge.length + 2; i++) faces.push([Number(i > mid), i, i - 1]);
	const normals = [
		...ends.map(({ u }) => radialNormal(frame, u)),
		...edge.map(({ normal }) => normal)
	];
	writer.face([...ends, ...edge], faces, frame.normal, WALL, normals);
}

/** Projects a wall chart onto one planar chord, keeping the ring stations coincident. */
export function facetPoint(frame: WallFrame, left: number, right: number, offset: number) {
	if (!frame.circle)
		return ({ x, y }: Vector2, depth: number): SurfacePoint =>
			wallPoint(frame, x, y, depth, depth ? 0.14 : 0);
	const from = radialNormal(frame, left);
	const to = radialNormal(frame, right);
	const { center, radius } = frame.circle;
	const inverse = 1 / (right - left);
	return ({ x, y }: Vector2, depth: number): SurfacePoint => {
		const u = x + offset;
		const point = from
			.clone()
			.lerp(to, (u - left) * inverse)
			.multiplyScalar(radius - depth)
			.add(center);
		point.y += y;
		return { point, u, ao: depth ? 0.14 : 0 };
	};
}
