/** Compiles a proposed district tree into a single seeded, stitched mesh. */

import { hashSeed } from '../seeded-random.ts';
import { bandsPattern } from './bands-pattern.ts';
import { negotiateBorders, type Pattern } from './border-chain.ts';
import { frameCell } from './cell-frame.ts';
import type { Grid } from './city-grid.ts';
import { contourPattern } from './contour-pattern.ts';
import {
	type District,
	type DistrictLoops,
	resolveBorders,
	traceDistricts
} from './district-regions.ts';
import { buildMesh, type GridMesh } from './grid-mesh.ts';
import type { GridValues } from './grid-options.ts';
import { hexPattern } from './hex-pattern.ts';
import { verifyBoundary } from './mesh-boundary.ts';
import { organicPolygons } from './organic-polygons.ts';
import { PointPool } from './point-pool.ts';
import { polarPattern } from './polar-pattern.ts';
import { polygonsPattern } from './polygons-pattern.ts';
import { quadPattern } from './quad-pattern.ts';
import { rectangularPattern } from './rectangular-pattern.ts';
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
	/** Compiled addresses for constant-time cell and point queries. */
	readonly indices: ReadonlyMap<string, number>;
	/** Packed geometry shared by the tree. */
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
	const mesh = deriveMesh(districts);
	const indices = new Map(mesh.cellKeys.map((key, index) => [key, index]));
	if (indices.size !== mesh.cellKeys.length) throw new RangeError('Grid cell keys must be unique');
	return { seed: rootSeed, mesh, indices };
}

/** Resolves an address in the same snapshot used for geometry. */
export function cellIndex(snapshot: GridSnapshot, key: string): number {
	const index = snapshot.indices.get(key);
	if (index === undefined) throw new RangeError(`Unknown cell key: ${key}`);
	return index;
}

/** Applies a proposed root name or variation to the original seed. */
export function plannedSeed(root: Grid, ownSeed: number, name: string, variation: number): number {
	if (!root.parent) return variation === 0 ? ownSeed : hashSeed(ownSeed, 'reroll', variation);
	const key = name || root.parent.children.indexOf(root);
	return deriveChildSeed(root.parent.seed, key, variation);
}

/** Includes local rerolls when planning a rename or a change of parent. */
function deriveChildSeed(parentSeed: number, key: string | number, variation: number): number {
	const base = hashSeed(parentSeed, 'Grid', key);
	return variation === 0 ? base : hashSeed(base, 'reroll', variation);
}

const DISTRICT_CAPACITY = 2 ** 16;
const ROOT_KEY = 'city';

function deriveMesh(districts: SeededDistrict[]): GridMesh {
	const pool = new PointPool(districts[0].values.region);
	const borders = resolveBorders(districts, pool);
	const loops = traceDistricts(borders, districts.length);
	const patterns = districts.map(({ seed, values }, index) =>
		createPattern(values, seed, loops[index], pool)
	);
	const chains = negotiateBorders(borders, patterns, pool);
	const cells = patterns.flatMap((pattern, district) => {
		const { key: prefix, values } = districts[district];
		return pattern
			.fill(loops[district], chains)
			.flatMap((cell) => frameCell(cell, pool.epsilon, values.pattern === 'polygons'))
			.map((cell) => ({ ...cell, district, key: `${prefix}:${cell.key}` }));
	});
	const mesh = buildMesh(
		cells,
		districts.map(({ key }) => key)
	);
	verifyBoundary(mesh, districts, borders, chains, pool);
	return mesh;
}

function createPattern(
	values: GridValues,
	seed: number,
	loops: DistrictLoops,
	pool: PointPool
): Pattern {
	switch (values.pattern) {
		case 'polygons':
			return values.polygons
				? polygonsPattern(values.polygons, pool)
				: organicPolygons(values, seed, pool);
		case 'voronoi':
			return voronoiPattern(values, seed, loops, pool);
		case 'square':
		case 'cartesian':
			return rectangularPattern(values, pool);
		case 'triangle':
			return trianglePattern(values, pool);
		case 'hex':
			return hexPattern(values, pool);
		case 'bands':
			return bandsPattern(values, pool);
		case 'contour':
			return contourPattern(values, pool);
		case 'polar':
			return polarPattern(values, pool);
		case 'quad':
			return quadPattern(values, seed, pool);
	}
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
