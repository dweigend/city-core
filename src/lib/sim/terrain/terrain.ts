/** Owns terrain inputs and lazily derives one shared surface for queries and rendering. */

import { CityNode, defineKind } from '../city-node.ts';
import { CityScene } from '../city-scene.ts';
import { hashSeed, defaults as seedDefaults } from '../seeded-random.ts';
import {
	defaults,
	type RiverPattern,
	type TerrainInputs,
	type TerrainJSON,
	type TerrainOptions,
	terrainEdit,
	terrainKind,
	variantCount
} from './terrain-inputs.ts';
import { surfaceCache, type TerrainSurface } from './terrain-surface.ts';

/** Seeded landscape in XZ meters. Queries outside the closed window throw RangeError. */
export class Terrain extends CityNode implements TerrainInputs {
	private inputs: TerrainInputs;
	private cache?: ReturnType<typeof surfaceCache>;

	/** Creates flat, dry ground by default. Invalid inputs throw RangeError. */
	constructor(options: TerrainOptions = {}) {
		super(options, terrainKind);
		const edit = terrainEdit(options);
		this.inputs = edit.inputs;
		this.ownSeed = edit.seed ?? this.ownSeed;
	}

	get size(): number {
		return this.inputs.size;
	}
	get spacing(): number {
		return this.inputs.spacing;
	}
	get relief(): number {
		return this.inputs.relief;
	}
	get terraces(): number {
		return this.inputs.terraces;
	}
	get roughness(): number {
		return this.inputs.roughness;
	}
	get runoff(): number {
		return this.inputs.runoff;
	}
	get sinuosity(): number {
		return this.inputs.sinuosity;
	}
	get riverPattern(): RiverPattern {
		return this.inputs.riverPattern;
	}
	get mobility(): number {
		return this.inputs.mobility;
	}
	get sea(): number | null {
		return this.inputs.sea;
	}

	/** Applies a whole patch atomically. Equivalent edits preserve the surface identity. */
	override setValues(patch: TerrainOptions): this {
		const { inputs, name = this.name, seed = this.ownSeed } = terrainEdit(patch, this.inputs);
		const renamed = name !== this.name;
		if (renamed && name && this.parent?.children.some((sibling) => sibling.name === name)) {
			throw new RangeError('name must be unique among siblings');
		}
		const keys = Object.keys(inputs) as (keyof TerrainInputs)[];
		const changed = keys.some((key) => inputs[key] !== this.inputs[key]);
		if (!changed && !renamed && seed === this.ownSeed) return this;
		if (changed) this.cache = undefined;
		this.inputs = inputs;
		this.ownSeed = seed;
		super.applyValue('name', name);
		this.emitChange();
		return this;
	}

	/** Derives independent detached alternatives without rerolling the source. */
	variants(count: number): readonly Terrain[] {
		const length = variantCount(count);
		const { seed, name } = this;
		return Array.from({ length }, (_, index) => {
			const variantSeed = hashSeed(seed, 'variant', index);
			return new Terrain({ ...this.inputs, name, seed: variantSeed });
		});
	}

	/** Ground elevation in meters on the rendered triangle. */
	heightAt(x: number, z: number): number {
		return this.currentSurface().sample(x, z).height;
	}

	/** Magnitude of the triangle gradient in meters per horizontal meter. */
	gradeAt(x: number, z: number): number {
		return this.currentSurface().sample(x, z).grade;
	}

	/** Water elevation in meters, or null on dry ground and at the shoreline. */
	waterAt(x: number, z: number): number | null {
		const { height, level } = this.currentSurface().sample(x, z);
		return level !== null && height < level ? level : null;
	}

	/** Vertical clearance in meters, negative under water, null without a water source. */
	shoreAt(x: number, z: number): number | null {
		const { height, level } = this.currentSurface().sample(x, z);
		return level === null ? null : height - level;
	}

	/** @internal Pull cache shared by the renderer and sibling layers. Includes inherited rerolls. */
	currentSurface(): TerrainSurface {
		const seed = this.seed;
		if (this.cache?.seed !== seed) this.cache = surfaceCache(this.inputs, seed);
		return this.cache.atStep(sceneOf(this)?.step ?? 0);
	}

	/** Saves the detached seed and local variation independently of the current parent. */
	override toJSON(): TerrainJSON {
		const keys = Object.keys(this.inputs) as (keyof TerrainInputs)[];
		const saved = keys.filter((key) => this.inputs[key] !== defaults[key]);
		return {
			...super.toJSON(),
			kind: terrainKind,
			...(this.ownSeed !== seedDefaults.seed && { seed: this.ownSeed }),
			...Object.fromEntries(saved.map((key) => [key, this.inputs[key]]))
		};
	}

	/** Restores validated inputs, local rerolls and registered children. */
	static override fromJSON(json: unknown): Terrain {
		const node = CityNode.restore(json, terrainKind);
		if (node instanceof Terrain) return node;
		throw new RangeError('kind must resolve to Terrain');
	}
}

/** Resolves the nearest scene's first direct terrain. Null selects the caller's flat fallback. */
export function findSceneTerrain(node: CityNode): Terrain | null {
	return sceneOf(node)?.children.find((child) => child instanceof Terrain) ?? null;
}

/** Detached terrain has no clock and evaluates at step zero. */
function sceneOf(node: CityNode): CityScene | null {
	let ancestor: CityNode | null = node;
	while (ancestor && !(ancestor instanceof CityScene)) ancestor = ancestor.parent;
	return ancestor;
}

defineKind(terrainKind, (name, { kind, children, variation, seed, ...fields }) => {
	if (seed !== undefined && typeof seed !== 'number')
		throw new RangeError('seed must be a resolved number');
	return new Terrain({ ...fields, name, seed });
});
