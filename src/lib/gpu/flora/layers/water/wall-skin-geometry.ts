/** Cuts the masonry of all walls into quads that leave every opening free (A9). */

import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';
import { masonryToWorld, type SurfaceRect } from '../../../../sim/flora/contracts/surfaces.ts';
import { freeCells, freeRim, type RimSegment } from '../../../../sim/flora/surfaces/free-cells.ts';
import { type AtlasTile, atlasPoint, type WallAtlas } from './wall-atlas.ts';

/** Gap to the masonry in meters; pen lines lie twice as high. */
const LIFT = 0.006;
/** Width in meters of the pen line around openings and wall edges. */
const PEN_WIDTH = 0.022;

/** A rectangle on one wall. */
interface SkinPatch {
	readonly tile: AtlasTile;
	readonly area: SurfaceRect;
	readonly isPen: boolean;
}

/**
 * One merged skin over the raw masonry behind the facade relief. Attribute `field` holds atlas
 * coordinates, attribute `place` holds wall meters and `1` on pen lines.
 */
export function createWallSkinGeometry(atlas: WallAtlas): BufferGeometry {
	const patches = atlas.tiles.flatMap(wallPatches);
	const positions: number[] = [];
	const fields: number[] = [];
	const places: number[] = [];
	for (const { tile, area, isPen } of patches) {
		for (const [u, v] of corners(area)) {
			positions.push(...masonryToWorld(tile.wall, u, v, isPen ? LIFT * 2 : LIFT));
			fields.push(...atlasPoint(atlas, tile, u, v));
			places.push(u, v, isPen ? 1 : 0);
		}
	}
	const indices = patches.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner));
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('field', new Float32BufferAttribute(fields, 2));
	geometry.setAttribute('place', new Float32BufferAttribute(places, 3));
	geometry.setIndex(indices);
	return geometry;
}

function wallPatches(tile: AtlasTile): SkinPatch[] {
	const { width, height, openings } = tile.wall;
	const wall = { u0: 0, v0: 0, u1: width, v1: height };
	return [
		...freeCells(wall, openings).map((area) => ({ tile, area, isPen: false })),
		...freeRim(wall, openings).map((edge) => ({ tile, area: penLine(edge), isPen: true }))
	];
}

/** Strip along one edge of the masonry. */
function penLine({ start, end, inward }: RimSegment): SurfaceRect {
	const [u, v] = inward.map((side) => side * PEN_WIDTH);
	return {
		u0: Math.min(start[0], start[0] + u),
		v0: Math.min(start[1], start[1] + v),
		u1: Math.max(end[0], end[0] + u),
		v1: Math.max(end[1], end[1] + v)
	};
}

function corners({ u0, v0, u1, v1 }: SurfaceRect): readonly (readonly [number, number])[] {
	return [
		[u0, v0],
		[u1, v0],
		[u1, v1],
		[u0, v1]
	];
}
