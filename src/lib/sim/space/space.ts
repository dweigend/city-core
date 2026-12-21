/** Owns the Space subtree and rebuilds its cell complex from the current Grid on demand. */

import { CityNode, defineKind } from '../city-node.ts';
import { findSceneChild } from '../city-scene.ts';
import { Grid } from '../grid/city-grid.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import { type CeilingOptions, sampleCeiling } from './ceiling.ts';
import type { SpaceComplex } from './space-complex.ts';
import {
	type AuthoredSpaceOptions,
	changedSpaceInputs,
	readSpaceOptions,
	resolveSpaceInputs,
	type SpaceDatum,
	type SpaceInputs,
	type SpaceJSON,
	type SpaceOptions,
	type SpacePattern,
	sameSpaceInputs,
	validateDetachedSpace
} from './space-options.ts';
import {
	locateSpaceCell,
	readSpaceCell,
	readSpaceNeighbors,
	type SpaceCell,
	type SpaceNeighbors
} from './space-queries.ts';
import {
	buildSpaceCells,
	buildSpaceComplex,
	readSpaceGridMesh,
	type SpaceCells
} from './space-zones.ts';

interface SpaceSource {
	readonly mesh: GridMesh;
	readonly seed: number;
}
type SpaceResult = SpaceSource & { readonly complex: SpaceComplex };
type SpaceSnapshot = SpaceResult | (SpaceSource & { readonly error: unknown });

/** A root or district of headless 3D cells defined over a sibling Grid. */
export class Space extends CityNode {
	private inputs: AuthoredSpaceOptions;
	private snapshot: SpaceSnapshot | undefined;
	/** Outlives the snapshot, so a ceiling edit only repacks. */
	private cells: SpaceCells | undefined;
	/** Creates detached Space with validated metric defaults. */
	constructor(options: SpaceOptions = {}) {
		const { name, ...inputs } = readSpaceOptions(options);
		validateDetachedSpace({ ...inputs, name });
		super({ name }, kind);
		this.inputs = inputs;
	}
	get pattern(): SpacePattern {
		return this.values.pattern;
	}
	get height(): number {
		return this.values.height;
	}
	get depth(): number {
		return this.values.depth;
	}
	/** Shared floor spacing in meters, inherited by children. */
	get floorHeight(): number {
		return this.values.floorHeight;
	}
	get cellSize(): number {
		return this.values.cellSize;
	}
	get organic(): number {
		return this.values.organic;
	}
	get weightSpread(): number {
		return this.values.weightSpread;
	}
	get relaxSteps(): number {
		return this.values.relaxSteps;
	}
	get sliceFloors(): boolean {
		return this.values.sliceFloors;
	}
	get district(): string | undefined {
		return this.inputs.district;
	}
	/** Frozen root ceiling, inherited by every zone. */
	get ceiling(): Required<CeilingOptions> | undefined {
		return this.root.inputs.ceiling;
	}
	/** One frozen snapshot shared by the root and all of its zones. */
	get complex(): SpaceComplex {
		return this.current.complex;
	}
	/** Adds zones after checking the whole batch for root-only inputs and valid extents. */
	override add(...nodes: CityNode[]): this {
		if (!nodes.length) return this;
		const datum = this.root.values;
		for (const node of nodes) {
			if (!(node instanceof Space)) throw new RangeError('Space children must be Space instances');
			if (node.inputs.floorHeight !== undefined)
				throw new RangeError('Only a root Space may set floorHeight');
			if (node.inputs.ceiling !== undefined)
				throw new RangeError('Only a root Space may set ceiling');
			node.validateZones(datum);
		}
		return super.add(...nodes);
	}
	/** Applies a validated edit atomically and invalidates the root snapshot. */
	override setValues(patch: SpaceOptions): this {
		const root = this.root;
		if (root !== this && patch && Object.hasOwn(patch, 'ceiling'))
			throw new RangeError('Only a root Space may set ceiling');
		const { name: patchedName, ...inputs } = readSpaceOptions(patch, this.inputs);
		const name = this.checkedName(patchedName);
		if (root !== this && inputs.floorHeight !== undefined)
			throw new RangeError('Only a root Space may set floorHeight');
		const values = resolveSpaceInputs(inputs, root === this ? undefined : root.values);
		if (root === this) this.validateZones(values, this);
		if (name === this.name && sameSpaceInputs(this.inputs, inputs)) return this;
		this.inputs = inputs;
		if (name !== this.name) return super.setValues({ name });
		this.emitChange();
		return this;
	}
	/** Returns the ceiling's world Y at finite world XZ, or undefined when inactive. */
	ceilingAt(x: number, z: number): number | undefined {
		return sampleCeiling(this.ceiling, x, z);
	}
	/** Returns the containing cell address, or undefined outside the Space volume. */
	cellAt(x: number, y: number, z: number): string | undefined {
		const { complex, mesh } = this.current;
		return locateSpaceCell(complex, mesh, x, y, z);
	}

	/** Returns metric data for a known cell address. */
	cell(key: string): SpaceCell {
		return readSpaceCell(this.complex, key);
	}
	/** Returns the cells connected through the specified cell's portals. */
	neighbors(key: string): SpaceNeighbors {
		return readSpaceNeighbors(this.complex, key);
	}

	/** Serializes authored Space inputs and descendants. */
	override toJSON(): SpaceJSON {
		const inputs = changedSpaceInputs(this.inputs, this.parent instanceof Space);
		return { ...super.toJSON(), kind, ...inputs };
	}

	/** Restores a validated Space subtree. */
	static override fromJSON(json: unknown): Space {
		return CityNode.restore(json, kind) as Space;
	}

	protected override emitChange(source: CityNode = this): void {
		this.snapshot = undefined;
		super.emitChange(source);
	}

	private get root(): Space {
		let root: Space = this;
		while (root.parent instanceof Space) root = root.parent;
		return root;
	}

	private get values(): SpaceInputs {
		const datum = this.parent instanceof Space ? this.root.values : undefined;
		return resolveSpaceInputs(this.inputs, datum);
	}

	private get current(): SpaceResult {
		const root = this.root;
		const grid = findSceneChild(root, Grid);
		const mesh = readSpaceGridMesh(grid);
		const seed = root.seed;
		if (root.snapshot?.mesh !== mesh || root.snapshot.seed !== seed)
			root.snapshot = root.derive({ mesh, seed }, grid);
		if ('error' in root.snapshot) throw root.snapshot.error;
		return root.snapshot;
	}

	private derive(source: SpaceSource, grid: Grid | undefined): SpaceSnapshot {
		try {
			const readInputs = (zone: Space) => ({
				...zone.values,
				ceiling: undefined,
				seed: zone.seed
			});
			this.cells = buildSpaceCells(this, source.mesh, !!grid, readInputs, this.cells);
			return { ...source, complex: buildSpaceComplex(this, this.cells, grid) };
		} catch (error) {
			return { ...source, error };
		}
	}

	private validateZones(datum: SpaceDatum, except?: CityNode): void {
		this.traverse((node) => {
			if (node instanceof Space && node !== except) resolveSpaceInputs(node.inputs, datum);
		});
	}
}
const kind = 'Space';
defineKind(
	kind,
	(name, { kind, variation, children, ...fields }) => new Space({ ...fields, name })
);
