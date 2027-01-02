/** Reads openings and roof covers from the triangles that a mesh grammar builds. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes, Scope } from '../../envelope/envelope-scope.ts';
import { type FacadeGrammar, type FacadeMeshBuffers, MaterialRole } from '../../grammars/index.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import type { SurfaceRect, WallOpening } from '../contracts/surfaces.ts';
import { unfrozenScope } from './building-pose.ts';
import { CoverageRaster } from './coverage-raster.ts';
import type { FacadeReading } from './facade-reading.ts';

/** Triangle corners in the local meters of the Envelope. */
type Triangle = readonly [Vec3, Vec3, Vec3];
type Raster = { readonly root: Scope; readonly raster: CoverageRaster };
type Walls = readonly (Raster & { readonly doors: CoverageRaster })[];

const OPENING_CELL = 0.1;
const ROOF_CELL = 0.5;
/** Farthest distance in meters between a pane and the wall plane it belongs to. */
const PANE_REACH = 1.8;
/** Height above a roof in meters from which geometry displaces plants or keeps the rain off. */
const COVER_HEIGHT = 0.25;
/** Border in meters whose parapets do not count as a roof cover. */
const ROOF_BORDER = 0.8;

/** Builds the facade once at full detail and rasterizes glass, doors and roof bodies. */
export function readMeshFacade(
	envelope: Envelope,
	grammar: FacadeGrammar,
	params: EnvelopeAttributes
): FacadeReading {
	const resolved = grammar.extract(params) as EnvelopeAttributes;
	const { opaque, glass } = grammar.build(envelope, { lod: 0, params: resolved });
	const roots = envelope.roots.filter(({ context }) => context.edgeRole !== 'party');
	const walls = roots
		.filter(({ context }) => !context.isTierTop)
		.map((root) => ({
			...rasterOf(root, OPENING_CELL),
			doors: rasterOf(root, OPENING_CELL).raster
		}));
	const roofs = roots
		.filter(({ context }) => context.isTierTop)
		.map((root) => rasterOf(root, ROOF_CELL));
	const isAperture = grammar.isAperture ?? (() => true);
	for (const buffers of [opaque, glass]) readTriangles(buffers, walls, roofs, isAperture);
	return {
		openings: new Map(walls.map((wall) => [wall.root.context.wallKey, openingsOf(wall)])),
		roofs: new Map(
			roofs.map(({ root, raster }) => [
				root.context.wallKey,
				{ share: raster.coveredShare(ROOF_BORDER), rects: raster.rects() }
			])
		)
	};
}

function rasterOf(root: Scope, cellSize: number): Raster {
	return {
		root: unfrozenScope(root),
		raster: new CoverageRaster(root.size[0], root.size[1], cellSize)
	};
}

function readTriangles(
	buffers: FacadeMeshBuffers,
	walls: Walls,
	roofs: readonly Raster[],
	isAperture: NonNullable<FacadeGrammar['isAperture']>
): void {
	const { indices, matMeta, triangleCount } = buffers;
	for (let i = 0; i < triangleCount * 3; i += 3) {
		const meta = indices[i] * 4;
		const role = matMeta[meta] as MaterialRole;
		const isGlazed = role === MaterialRole.glass || role === MaterialRole.door;
		const isPane = isGlazed && isAperture(role, matMeta[meta + 2]);
		if (!isPane && roofs.length === 0) continue;
		const triangle = triangleAt(buffers, i);
		if (isPane) {
			addPane(triangle, walls, role === MaterialRole.door);
		}
		for (const roof of roofs) addCover(triangle, roof);
	}
}

function triangleAt({ indices, positions }: FacadeMeshBuffers, first: number): Triangle {
	const corner = (offset: number): Vec3 => {
		const at = indices[first + offset] * 3;
		return [positions[at], positions[at + 1], positions[at + 2]];
	};
	return [corner(0), corner(1), corner(2)];
}

/** Marks a pane on the closest wall that it faces. */
function addPane(triangle: Triangle, walls: Walls, isDoor: boolean): void {
	const center = [0, 1, 2].map(
		(axis) => (triangle[0][axis] + triangle[1][axis] + triangle[2][axis]) / 3
	);
	let reach = PANE_REACH;
	let owner: Walls[number] | undefined;
	for (const wall of walls) {
		const [u, v, w] = toLocal(wall.root, center);
		const [width, height] = wall.root.size;
		if (Math.abs(w) >= reach || u < 0 || u > width || v < 0 || v > height) continue;
		reach = Math.abs(w);
		owner = wall;
	}
	if (!owner) return;
	const corners = triangle.map((corner) => planar(owner.root, corner));
	owner.raster.addTriangle(corners[0], corners[1], corners[2]);
	if (isDoor) owner.doors.addTriangle(corners[0], corners[1], corners[2]);
}

function addCover(triangle: Triangle, { root, raster }: Raster): void {
	if (triangle.every(([, y]) => y - root.y1 < COVER_HEIGHT)) return;
	const [a, b, c] = triangle.map((corner) => planar(root, corner));
	raster.addTriangle(a, b, c);
}

function openingsOf({ raster, doors }: Walls[number]): WallOpening[] {
	const doorRects = doors.rects();
	return raster.rects().map((rect) => ({
		...rect,
		kind: doorRects.some((door) => overlaps(door, rect)) ? 'door' : 'window'
	}));
}

function overlaps(a: SurfaceRect, b: SurfaceRect): boolean {
	return a.u0 < b.u1 && a.u1 > b.u0 && a.v0 < b.v1 && a.v1 > b.v0;
}

function planar(root: Scope, point: Vec3): Vec2 {
	const [u, v] = toLocal(root, point);
	return [u, v];
}

function toLocal({ origin, u, v, w }: Scope, point: readonly number[]): Vec3 {
	const x = point[0] - origin[0];
	const y = point[1] - origin[1];
	const z = point[2] - origin[2];
	return [
		x * u[0] + y * u[1] + z * u[2],
		x * v[0] + y * v[1] + z * v[2],
		x * w[0] + y * w[1] + z * w[2]
	];
}
