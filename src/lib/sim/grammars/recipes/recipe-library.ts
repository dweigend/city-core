/** Immutable `RecipeLibrary` that validates and deep-freezes its recipes on construction. */

import { validateRules } from '../../envelope/grammar-validate.ts';
import { assertAllowedKeys, assertSafeKey } from '../../envelope/grammar-when-validate.ts';
import { isPlainRecord } from '../../value-validation.ts';
import { validatePalette } from './recipe-palettes.ts';
import {
	DEFAULT_RECIPE_SLOTS,
	type ParamSpec,
	type Recipe,
	type RecipeSlot
} from './recipe-types.ts';

const RECIPE_KEYS = new Set(['name', 'slot', 'tags', 'weight', 'params', 'rules', 'palette']);

/** Immutable validated catalog of compositional `Recipe` fragments. */
export class RecipeLibrary {
	readonly slots: readonly RecipeSlot[];
	readonly recipes: readonly Recipe[];

	private readonly byName = new Map<string, Recipe>();
	private readonly slotMap = new Map<RecipeSlot, readonly Recipe[]>();

	/** Creates a validated, deeply frozen `RecipeLibrary`. */
	constructor(recipes: readonly Recipe[], slots: readonly RecipeSlot[] = DEFAULT_RECIPE_SLOTS) {
		if (!Array.isArray(recipes)) throw new RangeError('RecipeLibrary recipes must be an array');
		if (!Array.isArray(slots) || slots.length === 0) {
			throw new RangeError('RecipeLibrary requires at least one slot');
		}
		this.slots = Object.freeze([...slots]);
		for (const raw of recipes) {
			const recipe = validateRecipe(raw, this.slots, this.byName);
			this.byName.set(recipe.name, recipe);
		}
		this.recipes = Object.freeze([...this.byName.values()]);
		for (const slot of this.slots) {
			const members = this.recipes.filter((recipe) => recipe.slot === slot);
			if (members.length === 0) {
				throw new RangeError(`RecipeLibrary slot '${slot}' must have at least one recipe`);
			}
			this.slotMap.set(slot, Object.freeze(members));
		}
	}

	/** Looks up a recipe by its unique stable `name`. */
	get(name: string): Recipe | undefined {
		return this.byName.get(name);
	}

	/** Returns all recipes belonging to `slot`. */
	bySlot(slot: RecipeSlot): readonly Recipe[] {
		return this.slotMap.get(slot) ?? [];
	}

	/** Finds a recipe of `slot` by its name, else the first one that carries the tag `choice`. */
	find(slot: RecipeSlot, choice: string): Recipe | undefined {
		const recipes = this.bySlot(slot);
		return (
			recipes.find((recipe) => recipe.name === choice) ??
			recipes.find((recipe) => recipe.tags.includes(choice))
		);
	}

	/** Returns true if at least one recipe in the library declares `tag`. */
	hasTag(tag: string): boolean {
		return this.recipes.some((recipe) => recipe.tags.includes(tag));
	}

	/** Returns a new `RecipeLibrary` adding or replacing recipes by `name` without mutating self. */
	extend(extra: readonly Recipe[]): RecipeLibrary {
		if (!Array.isArray(extra)) throw new RangeError('RecipeLibrary.extend() expects an array');
		const merged = new Map(this.byName);
		const added = new Set<string>();
		for (const recipe of extra) {
			if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) {
				throw new RangeError('Recipe must be a plain object');
			}
			if (added.has(recipe.name)) {
				throw new RangeError(`RecipeLibrary.extend() received duplicate recipe '${recipe.name}'`);
			}
			added.add(recipe.name);
			merged.set(recipe.name, recipe);
		}
		return new RecipeLibrary([...merged.values()], this.slots);
	}
}

/** Throws `RangeError` unless `library` is `recipes.library` or an extension of it. */
export function assertRecipeLibrary(library: unknown): asserts library is RecipeLibrary {
	if (library instanceof RecipeLibrary) return;
	throw new RangeError('Recipes library must be recipes.library or an extension of it');
}

function validateRecipe(
	raw: Recipe,
	slots: readonly RecipeSlot[],
	existing: ReadonlyMap<string, Recipe>
): Recipe {
	if (!isPlainRecord(raw)) throw new RangeError('Recipe must be a plain object');
	const { name, slot, weight = 1, params, rules, palette } = raw;
	assertAllowedKeys(raw, RECIPE_KEYS, `Recipe '${String(name)}'`);
	if (typeof name !== 'string' || name.length === 0) {
		throw new RangeError('Recipe requires a non-empty string name');
	}
	if (name === 'auto') throw new RangeError("Recipe name 'auto' is reserved for open slots");
	if (existing.has(name)) throw new RangeError(`Duplicate recipe name '${name}'`);
	if (!slots.includes(slot)) {
		throw new RangeError(`Recipe '${name}' has unknown slot '${String(slot)}'`);
	}
	const tags = validateTags(name, raw.tags);
	if (!Number.isFinite(weight) || weight <= 0) {
		throw new RangeError(`Recipe '${name}' weight must be finite and positive`);
	}
	return Object.freeze({
		name,
		slot,
		tags,
		weight,
		...(params !== undefined && { params: validateParams(name, params) }),
		...(rules !== undefined && { rules: validateRules(rules) }),
		...(palette !== undefined && { palette: validatePalette(palette, `Recipe '${name}'.palette`) })
	});
}

function validateTags(name: string, tags: readonly string[]): readonly string[] {
	if (!Array.isArray(tags) || tags.length === 0) {
		throw new RangeError(`Recipe '${name}' requires a non-empty tags array`);
	}
	// Iteration also visits the holes of a sparse array, which `some()` skips.
	for (const tag of tags) {
		if (typeof tag !== 'string' || tag.length === 0) {
			throw new RangeError(`Recipe '${name}'.tags entries must be non-empty strings`);
		}
	}
	return Object.freeze([...new Set(tags)]);
}

function validateParams(
	name: string,
	params: Readonly<Record<string, ParamSpec>>
): Readonly<Record<string, ParamSpec>> {
	if (!isPlainRecord(params))
		throw new RangeError(`Recipe '${name}'.params must be a plain object`);
	const out: Record<string, ParamSpec> = {};
	for (const [key, spec] of Object.entries(params)) {
		const path = `Recipe '${name}'.params.${key}`;
		assertSafeKey(key, path);
		out[key] = validateParamSpec(spec, path);
	}
	return Object.freeze(out);
}

function validateParamSpec(spec: ParamSpec, path: string): ParamSpec {
	if (typeof spec === 'string' || typeof spec === 'boolean' || Number.isFinite(spec)) return spec;
	if (!Array.isArray(spec)) throw new RangeError(`${path} has invalid value`);
	const [min, max] = spec;
	if (spec.length !== 2 || !Number.isFinite(min) || !Number.isFinite(max) || min > max) {
		throw new RangeError(`${path} range must be finite [min, max]`);
	}
	return Object.freeze([min, max] as const);
}
