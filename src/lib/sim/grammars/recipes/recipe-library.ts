/**
 * Immutable, validated `RecipeLibrary` container for orthogonal compositional recipes.
 * Validates and deep-freezes all recipe rules, palettes, and parameters on construction.
 */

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

const RECIPE_KEYS = new Set<string>([
	'name',
	'slot',
	'tags',
	'weight',
	'params',
	'rules',
	'palette'
]);

/** Immutable validated catalog of compositional `Recipe` fragments. */
export class RecipeLibrary {
	readonly slots: readonly RecipeSlot[];
	readonly recipes: readonly Recipe[];

	private readonly byName = new Map<string, Recipe>();
	private readonly slotMap = new Map<RecipeSlot, readonly Recipe[]>();
	private readonly knownTags = new Set<string>();

	/** Creates a validated, deeply frozen `RecipeLibrary`. */
	constructor(recipes: readonly Recipe[], slots: readonly RecipeSlot[] = DEFAULT_RECIPE_SLOTS) {
		if (!Array.isArray(recipes)) throw new RangeError('RecipeLibrary recipes must be an array');
		if (!Array.isArray(slots) || slots.length === 0) {
			throw new RangeError('RecipeLibrary requires at least one slot');
		}
		this.slots = Object.freeze([...slots]);
		const slotSet = new Set<RecipeSlot>(this.slots);
		const buckets = new Map<RecipeSlot, Recipe[]>(this.slots.map((slot) => [slot, []]));
		const frozen: Recipe[] = [];

		for (const raw of recipes) {
			const clean = validateRecipe(raw, slotSet, this.byName);
			this.byName.set(clean.name, clean);
			buckets.get(clean.slot)?.push(clean);
			for (const tag of clean.tags) this.knownTags.add(tag);
			frozen.push(clean);
		}
		this.recipes = Object.freeze(frozen);
		for (const [slot, list] of buckets) {
			if (list.length === 0) {
				throw new RangeError(`RecipeLibrary slot '${slot}' must have at least one recipe`);
			}
			this.slotMap.set(slot, Object.freeze(list));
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
		return this.knownTags.has(tag);
	}

	/** Returns a new `RecipeLibrary` adding or replacing recipes by `name` without mutating self. */
	extend(extra: readonly Recipe[]): RecipeLibrary {
		if (!Array.isArray(extra)) throw new RangeError('RecipeLibrary.extend() expects an array');
		const merged = new Map<string, Recipe>(this.recipes.map((recipe) => [recipe.name, recipe]));
		const seenExtra = new Set<string>();
		for (const recipe of extra) {
			if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) {
				throw new RangeError('Recipe must be a plain object');
			}
			if (seenExtra.has(recipe.name)) {
				throw new RangeError(`RecipeLibrary.extend() received duplicate recipe '${recipe.name}'`);
			}
			seenExtra.add(recipe.name);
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
	slots: ReadonlySet<RecipeSlot>,
	existing: ReadonlyMap<string, Recipe>
): Recipe {
	if (!isPlainRecord(raw)) {
		throw new RangeError('Recipe must be a plain object');
	}
	assertAllowedKeys(raw, RECIPE_KEYS, `Recipe '${String(raw.name)}'`);
	if (typeof raw.name !== 'string' || raw.name.length === 0) {
		throw new RangeError('Recipe requires a non-empty string name');
	}
	if (raw.name === 'auto') throw new RangeError("Recipe name 'auto' is reserved for open slots");
	if (existing.has(raw.name)) throw new RangeError(`Duplicate recipe name '${raw.name}'`);
	if (!slots.has(raw.slot)) {
		throw new RangeError(`Recipe '${raw.name}' has unknown slot '${String(raw.slot)}'`);
	}
	const tags = validateTags(raw.name, raw.tags);
	const weight = raw.weight === undefined ? 1 : raw.weight;
	if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
		throw new RangeError(`Recipe '${raw.name}' weight must be finite and positive`);
	}
	const params = raw.params !== undefined ? validateParams(raw.name, raw.params) : undefined;
	const rules = raw.rules !== undefined ? validateRules(raw.rules) : undefined;
	const palette =
		raw.palette !== undefined
			? validatePalette(raw.palette, `Recipe '${raw.name}'.palette`)
			: undefined;
	return Object.freeze({
		name: raw.name,
		slot: raw.slot,
		tags,
		weight,
		...(params ? { params } : {}),
		...(rules ? { rules } : {}),
		...(palette ? { palette } : {})
	});
}

function validateTags(name: string, list: readonly string[]): readonly string[] {
	if (!Array.isArray(list) || list.length === 0) {
		throw new RangeError(`Recipe '${name}' requires a non-empty tags array`);
	}
	for (const item of list) {
		if (typeof item !== 'string' || item.length === 0) {
			throw new RangeError(`Recipe '${name}'.tags entries must be non-empty strings`);
		}
	}
	return Object.freeze([...new Set(list)]);
}

function validateParams(
	name: string,
	params: Readonly<Record<string, ParamSpec>>
): Readonly<Record<string, ParamSpec>> {
	if (!isPlainRecord(params)) {
		throw new RangeError(`Recipe '${name}'.params must be a plain object`);
	}
	const out: Record<string, ParamSpec> = {};
	for (const [key, spec] of Object.entries(params)) {
		assertSafeKey(key, `Recipe '${name}'.params.${key}`);
		out[key] = validateParamSpec(name, key, spec);
	}
	return Object.freeze(out);
}

function validateParamSpec(name: string, key: string, spec: ParamSpec): ParamSpec {
	if (Array.isArray(spec)) {
		const valid =
			spec.length === 2 &&
			typeof spec[0] === 'number' &&
			typeof spec[1] === 'number' &&
			Number.isFinite(spec[0]) &&
			Number.isFinite(spec[1]) &&
			spec[0] <= spec[1];
		if (!valid) {
			throw new RangeError(`Recipe '${name}'.params.${key} range must be finite [min, max]`);
		}
		return Object.freeze([spec[0], spec[1]] as const);
	}
	if (
		(typeof spec === 'number' && Number.isFinite(spec)) ||
		typeof spec === 'string' ||
		typeof spec === 'boolean'
	) {
		return spec;
	}
	throw new RangeError(`Recipe '${name}'.params.${key} has invalid value`);
}
