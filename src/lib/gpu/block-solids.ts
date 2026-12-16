/** Builds static perimeter walls, foundation skirts and roofs with live height and courtyard uniforms. */

import { attribute, positionLocal, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, ShapeUtils, Vector2 } from 'three/webgpu';
import { halfPlane } from '../sim/city/block-inset.ts';
import type { CityBlock } from '../sim/city/blocks.ts';
import { area, edges, type Point, type Ring } from '../sim/grid/planar-geometry.ts';
import { normal } from '../sim/paths/planar-axis.ts';
import type { CityUniforms } from './flow-style.ts';
import { pigment, type Triangles } from './triangle-batch.ts';

const massing = {
	skirt: 0.5,
	wing: 6.5,
	minimumCourtSide: 3.2,
	minimumCourtArea: 42,
	minimumCourtShare: 0.22,
	roof: pigment(0xd3d5d7),
	wall: pigment(0xbfc2c5)
};
const unbounded = (2 - 2 ** -23) * 2 ** 127;

interface BlockTriangles extends Triangles {
	readonly extrusion: number[];
}

/** Emits a single closed roof or a perimeter with a separately switchable center cap. */
export function blockSolid(block: CityBlock): Triangles {
	const record: BlockTriangles = { positions: [], paint: [], extrusion: [] };
	if (block.role !== 'built') return record;
	const add = (point: Point, top: boolean, color: number, cover = false) => {
		const height = top ? block.high : block.low - massing.skirt;
		record.positions.push(point[0], height, point[1]);
		record.paint.push(color);
		record.extrusion.push(Number(top), block.roofLimit ?? unbounded, Number(cover));
	};
	for (const ring of block.pieces) {
		const court = block.pieces.length === 1 ? courtyard(ring) : [];
		walls(ring, add);
		walls(court, add);
		roof(ring, court, add);
		if (court.length) roof(court.slice().reverse(), [], add, true);
	}
	return record;
}

/** One material per block draw. The owning batch releases it on replacement or disposal. */
export function blockMaterial(style: CityUniforms): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({ flatShading: true, roughness: 1, fog: false });
	const settings = attribute('extrusion', 'vec3');
	const top = positionLocal.y.add(settings.x.mul(style.height)).min(settings.y);
	material.positionNode = vec3(positionLocal.x, top, positionLocal.z);
	material.colorNode = attribute('paint', 'vec4').rgb;
	material.maskNode = settings.z.mul(style.hollow).lessThan(0.5);
	return material;
}

type AddVertex = (point: Point, top: boolean, color: number, cover?: boolean) => void;

function walls(ring: Ring, add: AddVertex): void {
	for (const [first, last] of edges(ring)) {
		add(first, false, massing.wall);
		add(first, true, massing.wall);
		add(last, true, massing.wall);
		add(first, false, massing.wall);
		add(last, true, massing.wall);
		add(last, false, massing.wall);
	}
}

function roof(ring: Ring, court: Ring, add: AddVertex, cover = false): void {
	const points = [...ring, ...court];
	const contour = (loop: Ring) => loop.map((point) => new Vector2(...point));
	const holes = court.length ? [contour(court)] : [];
	for (const triangle of ShapeUtils.triangulateShape(contour(ring), holes)) {
		for (const index of triangle.reverse()) add(points[index], true, massing.roof, cover);
	}
}

/** Inward-facing court walls use the opposite winding of the outside perimeter. */
function courtyard(ring: Ring): Ring {
	const { wing, minimumCourtSide, minimumCourtArea, minimumCourtShare } = massing;
	const recess = (depth: number) =>
		edges(ring).reduce<Ring>(
			(piece, [from, to]) => halfPlane(piece, from, normal(from, to), depth),
			ring
		);
	const opening = recess(wing);
	if (area(opening) < Math.max(minimumCourtArea, area(ring) * minimumCourtShare)) return [];
	if (recess(wing + minimumCourtSide / 2).length < 3) return [];
	return opening.slice().reverse();
}
