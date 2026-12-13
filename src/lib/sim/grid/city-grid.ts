/** Owns district inputs and the root mesh shared by all grids in a district tree. */

import { CityNode, type CityNodeJSON, defineKind } from '../city-node.ts';
import { locateCell } from './cell-lookup.ts';
import { cellIndex, compileDistricts, type GridSnapshot, plannedSeed } from './district-mesh.ts';
import * as geometry from './grid-mesh.ts';
import * as options from './grid-options.ts';
import type { Point, Ring } from './planar-geometry.ts';
import { type AdaptedSnapshot, adaptGrid, terrainPoint } from './terrain-adapt.ts';

export type GridJSON = CityNodeJSON & options.GridOptions & { readonly kind: 'Grid' };

/** A district with a flat 10 m square lattice by default. */
export class Grid extends CityNode {
	private inputs: options.GridOptions;
	private adapted?: AdaptedSnapshot;
	private snapshot?: GridSnapshot;
	private prepared?: GridSnapshot;

	/** Creates a detached grid. Invalid region or pattern inputs throw RangeError. */
	constructor(input: options.GridOptions = {}) {
		const { name, ...inputs } = options.readGridOptions(input);
		super({ name }, KIND);
		this.inputs = inputs;
	}
	get pattern(): options.GridValues['pattern'] {
		return this.values.pattern;
	}
	get region(): Ring {
		return this.values.region;
	}
	get cellSize(): number {
		return this.values.cellSize;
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

	/** All districts read their root's terrain settings. */
	get adapt(): options.GridAdaptOptions | undefined {
		return this.rootGrid.inputs.adapt;
	}

	/** One snapshot per root, including the current sibling terrain when enabled. */
	get mesh(): geometry.GridMesh {
		return this.current.mesh;
	}

	/** Checks the prospective district layout before moving any child grids. */
	override add(...nodes: CityNode[]): this {
		if (!nodes.length) return this;
		const incoming = new Set<Grid>();
		for (const node of nodes) {
			if (!(node instanceof Grid)) throw new RangeError('Grid children must be Grid instances');
			if (node.inputs.adapt) throw new RangeError('Only a root Grid may set adapt');
			incoming.add(node);
		}
		for (let ancestor: CityNode | null = this; ancestor; ancestor = ancestor.parent) {
			if (ancestor instanceof Grid && incoming.has(ancestor))
				throw new RangeError('children cannot include self or ancestors');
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
	override setValues(patch: options.GridPatch): this {
		const { name = this.name, ...inputs } = options.readGridOptions(patch, this.inputs);
		if (inputs.adapt && this.parent instanceof Grid)
			throw new RangeError('Only a root Grid may set adapt');
		if (!Object.keys(patch).length) return this;
		if (name && name !== this.name && this.parent?.children.some((node) => node.name === name))
			throw new RangeError('name must be unique among siblings');
		this.prepared = Object.keys(patch).every((key) => key === 'adapt')
			? this.rootGrid.snapshot
			: this.compile(new Set(), name, options.resolveGridValues(inputs));
		this.inputs = inputs;
		if (name !== this.name) return super.setValues({ name });
		this.emitChange();
		return this;
	}

	/** Publishes a new variation only after its full district tree compiles. */
	override reroll(): this {
		this.prepared = this.compile(new Set(), this.name, this.values, this.rerollCount + 1);
		return super.reroll();
	}

	/** Returns a district-qualified address, or undefined outside the root. */
	cellAt(x: number, z: number): string | undefined {
		const mesh = this.mesh;
		return mesh.cellKeys[locateCell(mesh, x, z)];
	}

	/** Reads a ring and its neighbors. An unknown address throws RangeError. */
	cell(key: string): geometry.GridCell {
		const snapshot = this.current;
		return geometry.readCell(snapshot.mesh, cellIndex(snapshot, key));
	}

	/** Samples the local frame. Bounding rectangles can extend outside the ring. */
	point(key: string, u: number, v: number): geometry.GridPoint {
		const snapshot = this.current;
		const point = geometry.sampleCell(snapshot.mesh, cellIndex(snapshot, key), u, v);
		return snapshot.drape ? terrainPoint(snapshot.drape, point) : point;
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
			root.adapted = undefined;
			root.snapshot = this.prepared;
			this.prepared = undefined;
		}
		super.emitChange(source);
	}

	private get values(): options.GridValues {
		return options.resolveGridValues(this.inputs);
	}

	private get rootGrid(): Grid {
		let root: Grid = this;
		while (root.parent instanceof Grid) root = root.parent;
		return root;
	}

	private get current(): GridSnapshot {
		const root = this.rootGrid;
		if (root.snapshot?.seed !== root.seed) root.snapshot = root.compile();
		if (!root.inputs.adapt) return root.snapshot;
		root.adapted = adaptGrid(root, root.snapshot, root.inputs.adapt, root.adapted);
		return root.adapted ?? root.snapshot;
	}

	private compile(
		incoming = new Set<Grid>(),
		name = this.name,
		values = this.values,
		variation = this.rerollCount
	): GridSnapshot {
		const root = this.rootGrid;
		const rootSeed = root === this ? plannedSeed(root, this.ownSeed, name, variation) : root.seed;
		return compileDistricts(root, rootSeed, (node) => {
			const children = node.children.filter(
				(child): child is Grid => child instanceof Grid && !incoming.has(child)
			);
			if (node === this) return { name, variation, values, children: [...children, ...incoming] };
			return { name: node.name, variation: node.rerollCount, values: node.values, children };
		});
	}
}

const KIND = 'Grid';

defineKind(KIND, (name, { kind, variation, children, ...fields }) => {
	return new Grid({ ...fields, name: name ?? '' });
});
