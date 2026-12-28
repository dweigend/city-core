/** Clipped planar tilings for hinged shutters and mineral reveals, in wall meters. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { ChartRect } from '../../facade/convex-cell.ts';
import { cellCentroid, clipHalfPlane, signedArea } from '../../facade/convex-cell.ts';
import type { EcoTopology } from '../eco-params.ts';
import { ecoPowerCells } from './eco-power-cells.ts';

/** One clipped cell, its pivot and optional saddle-shaped aperture boundary. */
export interface GridCell {
	readonly border: Vector2[];
	readonly center: Vector2;
	readonly aperture: Vector2[];
}

/** Fills a frame with edge-sharing cells. Radius is the side length for equilateral triangles. */
export function gridCells(
	pattern: EcoTopology,
	frame: ChartRect,
	radius: number,
	segments: number
): GridCell[] {
	if (pattern === 'triangle' || pattern === 'hex')
		return regularCells(frame, radius, pattern === 'hex');
	const { left, right, low, high } = frame;
	const columns = Math.max(1, Math.round((right - left) / radius));
	const rows = Math.max(1, Math.round((high - low) / radius));
	const width = (right - left) / columns;
	const height = (high - low) / rows;
	const points = Array.from({ length: columns * rows }, (_, index) => [
		index % columns,
		Math.floor(index / columns)
	]);
	if (pattern === 'voronoi') {
		const sites = points.map(([i, j]) => ({
			point: new Vector2(
				left + width * (i + 0.5 + 0.31 * Math.sin(7 * i + 13 * j)),
				high - height * (j + 0.5 + 0.32 * Math.cos(17 * i - 5 * j))
			),
			weight: 0
		}));
		return ecoPowerCells(sites, frame, radius).map(cellOf);
	}
	const place = (i: number, j: number) => {
		const x = left + width * i;
		const y = high - height * j;
		if (pattern === 'lens') return new Vector2(x, y);
		const dx =
			i === 0 || i === columns ? 0 : 0.18 * width * Math.sin((Math.PI * (high - y)) / 3.75);
		const dy = j === 0 || j === rows ? 0 : 0.16 * height * Math.sin((Math.PI * (x - left)) / 3);
		return new Vector2(x + dx, y - dy);
	};
	return points.map(([i, j]) => {
		const border = [place(i, j + 1), place(i + 1, j + 1), place(i + 1, j), place(i, j)];
		const center = place(i + 0.5, j + 0.5);
		const aperture = pattern === 'lens' ? saddle(center, width, height, i + j, segments) : border;
		return { border, center, aperture };
	});
}

function saddle(
	center: Vector2,
	width: number,
	height: number,
	parity: number,
	segments: number
): Vector2[] {
	return Array.from({ length: segments }, (_, i) => {
		const angle = (i * 2 * Math.PI) / segments;
		const y = 0.32 * Math.sin(angle) + (-1) ** parity * 0.14 * Math.sin(2 * angle);
		return new Vector2(center.x + width * 0.45 * Math.cos(angle), center.y + height * y);
	});
}

function regularCells(frame: ChartRect, radius: number, isHex: boolean): GridCell[] {
	const { left, right, low, high } = frame;
	const rise = (Math.sqrt(3) * radius) / 2;
	const pitch = isHex ? 3 * radius : radius;
	const columns = Math.ceil((right - left) / pitch) + 2;
	const rows = Math.ceil((high - low) / rise) + 1;
	const cells: GridCell[] = [];
	for (let j = 0; j < rows; j++) {
		for (let i = -1; i < columns; i++) {
			const x = left + pitch * (i + 0.5 * (j % 2));
			const y = high - rise * j;
			const tiles = isHex ? [hexagon(x, y, radius)] : triangles(x, y, radius, rise);
			tiles.forEach((tile) => {
				const border = clipTile(tile, frame);
				if (signedArea(border) > 0.0001) cells.push(cellOf(border));
			});
		}
	}
	return cells;
}

function cellOf(border: Vector2[]): GridCell {
	return { border, center: cellCentroid(border), aperture: border };
}

function hexagon(x: number, y: number, radius: number): Vector2[] {
	return Array.from(
		{ length: 6 },
		(_, i) =>
			new Vector2(
				x + radius * Math.cos((i * Math.PI) / 3),
				y + radius * Math.sin((i * Math.PI) / 3)
			)
	);
}

function triangles(x: number, y: number, side: number, rise: number): Vector2[][] {
	const bottom = new Vector2(x + side / 2, y - rise);
	const top = new Vector2(x + side, y);
	return [
		[new Vector2(x, y), bottom, top],
		[bottom, new Vector2(x + 1.5 * side, y - rise), top]
	];
}

function clipTile(tile: Vector2[], { left, right, low, high }: ChartRect): Vector2[] {
	let border = clipHalfPlane(tile, new Vector2(-1, 0), -left);
	border = clipHalfPlane(border, new Vector2(1, 0), right);
	border = clipHalfPlane(border, new Vector2(0, -1), -low);
	return clipHalfPlane(border, new Vector2(0, 1), high);
}
