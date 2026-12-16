/** Owns automatic pedestrian connections on the first active Grid and optional Terrain. */

import { CityNode, defineKind } from '../city-node.ts';
import { buildMesh } from '../grid/grid-mesh.ts';
import { hashSeed } from '../seeded-random.ts';
import { findSceneGrid } from '../space/space-zones.ts';
import { findSceneTerrain } from '../terrain/terrain.ts';
import { defaults as terrainDefaults } from '../terrain/terrain-inputs.ts';
import { surfaceCache } from '../terrain/terrain-surface.ts';
import { validateString } from '../value-validation.ts';
import {
	defaults,
	type PathScope,
	type PathsInputs,
	type PathsJSON,
	type PathsOptions,
	readPaths,
	readScope
} from './path-options.ts';
import { PathCache, type PathPlan, type Planning } from './path-plan.ts';
import type { PathNetwork } from './street-graph.ts';

const emptyMesh = buildMesh([], []);
const flat = surfaceCache({ ...terrainDefaults, size: 2, spacing: 1 }, 0).atStep(0);

/** Package-private access to the original design, omitted from the public entry point. */
export const planning = Symbol('Paths planning');

/** Plans dry streets and bridges without modifying any lower layer. */
export class Paths extends CityNode implements PathsInputs {
	private inputs: PathsInputs;
	private local?: PathScope;
	private readonly cache = new PathCache();

	/** Creates an empty detached network. Invalid metric settings throw RangeError. */
	constructor(options: PathsOptions = {}) {
		checkOptions(options);
		super(options, kind);
		this.inputs = readPaths(options);
		this.local = readScope(options);
	}

	override get seed(): number {
		const seed = hashSeed(this.parent?.seed ?? this.ownSeed, 'paths', this.name);
		return this.rerollCount ? hashSeed(seed, 'reroll', this.rerollCount) : seed;
	}
	get laneWidth(): number {
		return this.inputs.laneWidth;
	}
	get maxWidth(): number {
		return this.inputs.maxWidth;
	}
	get quayWidth(): number {
		return this.inputs.quayWidth;
	}
	get plazaRadius(): number {
		return this.inputs.plazaRadius;
	}
	get bridgeWidth(): number {
		return this.inputs.bridgeWidth;
	}
	get bridgeSpan(): number {
		return this.inputs.bridgeSpan;
	}
	get minWidth(): number {
		return this.inputs.minWidth;
	}
	get maxGrade(): number {
		return this.inputs.maxGrade;
	}
	get detourThreshold(): number {
		return this.inputs.detourThreshold;
	}
	get superblock(): number {
		return this.inputs.superblock;
	}
	get asymmetry(): number {
		return this.inputs.asymmetry;
	}
	get scope(): PathScope | undefined {
		return this.local;
	}

	/** Read-only connections, unchanged by a scoped width edit. */
	get network(): PathNetwork {
		return this.plan.network;
	}

	/** Reuses all unaffected planning stages, including across clock ticks on static ground. */
	get plan(): PathPlan {
		return this[planning].plan;
	}

	/** @internal Original and edited reservations for City. */
	get [planning](): Planning {
		const mesh = findSceneGrid(this)?.mesh ?? emptyMesh;
		const surface = mesh === emptyMesh ? flat : (findSceneTerrain(this)?.currentSurface() ?? flat);
		return this.cache.read(mesh, surface, this.seed, this.inputs, this.local);
	}

	/** Validates the whole edit before emitting one change. Explicit undefined clears scope. */
	override setValues(patch: PathsOptions): this {
		checkOptions(patch);
		const name = patch.name === undefined ? this.name : validateString('name', patch.name);
		const inputs = readPaths(patch, this.inputs);
		const scope = readScope(patch, this.local);
		if (name !== this.name && name && this.parent?.children.some((node) => node.name === name))
			throw new RangeError('name must be unique among siblings');
		if (name === this.name && this.inputs === inputs && this.local === scope) return this;
		this.inputs = inputs;
		this.local = scope;
		super.applyValue('name', name);
		this.emitChange();
		return this;
	}

	/** Serializes nondefault metric inputs and the authored scope only. */
	override toJSON(): PathsJSON {
		const keys = Object.keys(defaults) as (keyof PathsInputs)[];
		const saved = keys.filter((key) => defaults[key] !== this.inputs[key]);
		return {
			...super.toJSON(),
			kind,
			...Object.fromEntries(saved.map((key) => [key, this.inputs[key]])),
			...(this.local && { scope: this.local })
		};
	}
}

const kind = 'Paths';
let empty: Planning | undefined;

/** Shared empty design for City nodes without a sibling Paths. */
export function emptyPlanning(): Planning {
	empty ??= new PathCache().read(emptyMesh, flat, 0, defaults);
	return empty;
}

function checkOptions(options: PathsOptions): void {
	if (!options || typeof options !== 'object' || Array.isArray(options))
		throw new RangeError('Paths options must be an object');
}

defineKind(
	kind,
	(name, { kind, variation, children, ...fields }) => new Paths({ ...fields, name })
);
