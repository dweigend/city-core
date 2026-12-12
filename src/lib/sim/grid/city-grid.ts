/** Owns district inputs and the root mesh shared by all grids in a district tree. */

import { CityNode, type CityNodeJSON, defineKind } from '../city-node.ts';
import { compileDistricts, deriveChildSeed, type GridSnapshot } from './district-mesh.ts';
import {
	type GridCell,
	type GridMesh,
	type GridPoint,
	locateCell,
	readCell,
	sampleCell
} from './grid-mesh.ts';
import {
	type GridOptions,
	type GridPatch,
	type GridValues,
	readGridOptions,
	resolveGridValues
} from './grid-options.ts';
import type { Point, Ring } from './planar-geometry.ts';

export type GridJSON = CityNodeJSON & GridOptions & { readonly kind: 'Grid' };

/** A district with a flat 10 m square lattice by default. */
export class Grid extends CityNode {
	private inputs: GridOptions;
	private snapshot?: GridSnapshot;
	private prepared?: GridSnapshot;

	/** Creates a detached grid. Invalid region or pattern inputs throw RangeError. */
	constructor(options: GridOptions = {}) {
		const { name, ...inputs } = readGridOptions(options);
		super({ name }, KIND);
		this.inputs = inputs;
	}

	get pattern(): GridValues['pattern'] {
		return this.values.pattern;
	}

	get region(): Ring {
		return this.values.region;
	}

	get cellSize(): number | undefined {
		const values = this.values;
		return 'cellSize' in values ? values.cellSize : undefined;
	}

	get cellDepth(): number | undefined {
		const values = this.values;
		return 'cellDepth' in values ? values.cellDepth : undefined;
	}

	get rotation(): number | undefined {
		const values = this.values;
		return 'rotation' in values ? values.rotation : undefined;
	}

	get sectors(): number | undefined {
		const values = this.values;
		return 'sectors' in values ? values.sectors : undefined;
	}

	get origin(): Point | undefined {
		const values = this.values;
		return 'origin' in values ? values.origin : undefined;
	}

	get organic(): number | undefined {
		const values = this.values;
		return 'organic' in values ? values.organic : undefined;
	}

	get relaxSteps(): number | undefined {
		const values = this.values;
		return 'relaxSteps' in values ? values.relaxSteps : undefined;
	}

	get polygons(): readonly Ring[] | undefined {
		const values = this.values;
		return 'polygons' in values ? values.polygons : undefined;
	}

	/** One snapshot per root, rebuilt when an ancestor changes its effective seed. */
	get mesh(): GridMesh {
		const root = this.rootGrid;
		if (root.snapshot?.seed !== root.seed) root.snapshot = root.compile();
		return root.snapshot.mesh;
	}

	/** Checks the prospective district layout before moving any child grids. */
	override add(...nodes: CityNode[]): this {
		if (!nodes.length) return this;
		const incoming = new Set<Grid>();
		for (const node of nodes) {
			if (!(node instanceof Grid)) throw new RangeError('Grid children must be Grid instances');
			incoming.add(node);
		}
		for (let ancestor: CityNode | null = this; ancestor; ancestor = ancestor.parent) {
			if (ancestor instanceof Grid && incoming.has(ancestor)) {
				throw new RangeError('children cannot include self or ancestors');
			}
		}
		this.prepared = this.compile(incoming);
		try {
			super.add(...nodes);
		} finally {
			this.prepared = undefined;
		}
		for (const node of incoming) node.snapshot = undefined;
		return this;
	}

	/** Validates the patch and resulting topology before emitting one subtree change. */
	override setValues(patch: GridPatch): this {
		const { name = this.name, ...inputs } = readGridOptions(patch, this.inputs);
		if (!Object.keys(patch).length) return this;
		if (name && name !== this.name && this.parent?.children.some((node) => node.name === name)) {
			throw new RangeError('name must be unique among siblings');
		}
		this.prepared = this.compile(new Set(), name, resolveGridValues(inputs));
		this.inputs = inputs;
		if (name !== this.name) return super.setValues({ name });
		this.emitChange();
		return this;
	}

	/** Returns a district-qualified address, or undefined outside the root. */
	cellAt(x: number, z: number): string | undefined {
		const mesh = this.mesh;
		return mesh.cellKeys[locateCell(mesh, x, z)];
	}

	/** Reads a ring and its neighbors. An unknown address throws RangeError. */
	cell(key: string): GridCell {
		const mesh = this.mesh;
		return readCell(mesh, cellIndex(mesh, key));
	}

	/** Samples the local frame. Bounding rectangles can extend outside the ring. */
	point(key: string, u: number, v: number): GridPoint {
		const mesh = this.mesh;
		return sampleCell(mesh, cellIndex(mesh, key), u, v);
	}

	/** Restores only Grid trees with validated pattern inputs. */
	static override fromJSON(json: unknown): Grid {
		return CityNode.restore(json, KIND) as Grid;
	}

	/** Stores authored inputs and the CityNode subtree, excluding inferred values and geometry. */
	override toJSON(): GridJSON {
		return { ...super.toJSON(), kind: KIND, ...this.inputs };
	}

	protected override emitChange(source: CityNode = this): void {
		const root = this.rootGrid;
		if (this !== root) this.snapshot = undefined;
		if (source === this || !(source instanceof Grid)) {
			root.snapshot = this.prepared;
			this.prepared = undefined;
		}
		super.emitChange(source);
	}

	private get values(): GridValues {
		return resolveGridValues(this.inputs);
	}

	private get rootGrid(): Grid {
		let root: Grid = this;
		while (root.parent instanceof Grid) root = root.parent;
		return root;
	}

	private plannedSeed(name: string): number {
		if (!this.parent || name === this.name) return this.seed;
		const key = name || this.parent.children.indexOf(this);
		return deriveChildSeed(this.parent.seed, key, this.rerollCount);
	}

	private compile(
		incoming = new Set<Grid>(),
		name = this.name,
		values = this.values
	): GridSnapshot {
		const root = this.rootGrid;
		const rootSeed = root.plannedSeed(root === this ? name : root.name);
		return compileDistricts(root, rootSeed, (node) => {
			const children = node.children.filter(
				(child): child is Grid => child instanceof Grid && !incoming.has(child)
			);
			const variation = node.rerollCount;
			if (node === this) return { name, variation, values, children: [...children, ...incoming] };
			return { name: node.name, variation, values: node.values, children };
		});
	}
}

const KIND = 'Grid';

function cellIndex(mesh: GridMesh, key: string): number {
	const index = mesh.cellKeys.indexOf(key);
	if (index < 0) throw new RangeError(`Unknown cell key: ${key}`);
	return index;
}

function fromGridJSON(name: string | undefined, json: Readonly<Record<string, unknown>>): Grid {
	const { kind, variation, children, ...fields } = json;
	return new Grid({ ...fields, name: name ?? '' });
}

defineKind(KIND, fromGridJSON);
