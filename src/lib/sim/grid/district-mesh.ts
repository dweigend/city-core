/** Compiles a proposed district tree into a single seeded, stitched mesh. */

import { hashSeed } from '../seeded-random.ts';
import { negotiateBorders } from './border-chain.ts';
import { frameCell } from './cell-frame.ts';
import type { Grid } from './city-grid.ts';
import { type District, resolveBorders, traceDistricts } from './district-regions.ts';
import { buildMesh, type GridMesh } from './grid-mesh.ts';
import type { GridValues } from './grid-options.ts';
import { hexPattern } from './hex-pattern.ts';
import { PointPool } from './point-pool.ts';
import { polygonsPattern } from './polygons-pattern.ts';
import { quadPattern } from './quad-pattern.ts';
import { squarePattern } from './square-pattern.ts';
import { trianglePattern } from './triangle-pattern.ts';

import { voronoiPattern } from './voronoi-pattern.ts';

interface DistrictView {
	readonly name: string;
	readonly variation: number;
	readonly values: GridValues;
	readonly children: readonly Grid[];
}

interface SeededDistrict extends District {
	readonly seed: number;
}

export interface GridSnapshot {
	/** Effective root seed at compilation, including scene and root rerolls. */
	readonly seed: number;
	readonly mesh: GridMesh;
}

/** Reads the proposed links and values before the owning Grid publishes its change. */
export function compileDistricts(
	root: Grid,
	rootSeed: number,
	read: (node: Grid) => DistrictView
): GridSnapshot {
	const districts: SeededDistrict[] = [];
	function visit(view: DistrictView, key: string, parent: number, nodeSeed: number): void {
		const index = districts.push({ key, parent, values: view.values, seed: nodeSeed }) - 1;
		if (districts.length > DISTRICT_CAPACITY)
			throw new RangeError('Grid exceeds Uint16 district capacity');
		const children = view.children.map((child, i) => ({ ...read(child), index: i }));
		children.sort((first, second) => compareNames(first.name, second.name));
		for (const child of children) {
			const segment = child.name ? escapeName(child.name) : `%#${child.index}`;
			const childSeed = deriveChildSeed(nodeSeed, child.name || child.index, child.variation);
			visit(child, `${key}/${segment}`, index, childSeed);
		}
	}
	const view = read(root);
	visit(view, escapeName(view.name || ROOT_KEY), -1, rootSeed);
	return { seed: rootSeed, mesh: deriveMesh(districts) };
}

/** Includes local rerolls when planning a rename or a change of parent. */
export function deriveChildSeed(
	parentSeed: number,
	key: string | number,
	variation: number
): number {
	const base = hashSeed(parentSeed, 'Grid', key);
	return variation === 0 ? base : hashSeed(base, 'reroll', variation);
}

const DISTRICT_CAPACITY = 2 ** 16;
const ROOT_KEY = 'city';

function deriveMesh(districts: SeededDistrict[]): GridMesh {
	const pool = new PointPool(districts[0].values.region);
	const borders = resolveBorders(districts, pool);
	const loops = traceDistricts(borders, districts.length);
	const patterns = districts.map(({ seed, values }, index) => {
		if (values.pattern === 'polygons') return polygonsPattern(values.polygons, pool);
		if (values.pattern === 'voronoi') return voronoiPattern(values, seed, loops[index], pool);
		if (values.pattern === 'square') return squarePattern(values, pool);
		if (values.pattern === 'triangle') return trianglePattern(values, pool);
		if (values.pattern === 'hex') return hexPattern(values, pool);
		return quadPattern(values, seed, pool);
	});
	const chains = negotiateBorders(borders, patterns, pool);
	const cells = patterns.flatMap((pattern, district) => {
		const { key: prefix, values } = districts[district];
		return pattern
			.fill(loops[district], chains)
			.flatMap((cell) => frameCell(cell, pool.epsilon, values.pattern === 'polygons'))
			.map((cell) => ({ ...cell, district, key: `${prefix}:${cell.key}` }));
	});
	return buildMesh(
		cells,
		districts.map(({ key }) => key)
	);
}

function compareNames(first: string, second: string): number {
	if (first === second) return 0;
	return first < second ? -1 : 1;
}

function escapeName(name: string): string {
	return name.replace(
		/[%/:]|[^ -~]/g,
		(character) => `%${character.charCodeAt(0).toString(16).padStart(4, '0')}`
	);
}
