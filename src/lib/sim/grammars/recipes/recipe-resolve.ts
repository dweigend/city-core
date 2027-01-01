/**
 * Deterministic recipe composition: picks one recipe per slot from explicit choices or weighted
 * A-Res scores keyed by recipe name (A6), samples `[min, max]` ranges and merges the fragments.
 *
 * @source Efraimidis & Spirakis (2006), "Weighted random sampling with a reservoir",
 *         Information Processing Letters 97(5), 181-185.
 */

import type { EnvelopeAttributes, EnvelopeValue } from '../../envelope/envelope-scope.ts';
import type { Palette } from '../../envelope/grammar-rules.ts';
import { validateRules } from '../../envelope/grammar-validate.ts';
import {
	assertAllowedKeys,
	assertSafeKey,
	validatePrimitiveValue
} from '../../envelope/grammar-when-validate.ts';
import { hashSeed, rng } from '../../seeded-random.ts';
import { isPlainRecord } from '../../value-validation.ts';
import { defaultRecipes } from './recipe-catalog.ts';
import { assertRecipeLibrary, type RecipeLibrary } from './recipe-library.ts';
import { validatePalette } from './recipe-palettes.ts';
import type {
	ParamSpec,
	Recipe,
	RecipeSlot,
	RecipesOptions,
	RecipesPick,
	RecipesPlan
} from './recipe-types.ts';
import type { RecipesParams } from './recipes-params.ts';

/** Validated options with every default filled in. */
type CheckedOptions = Required<RecipesOptions>;

const DEFAULT_SEED = 1;
const MIN_UNIFORM = 1e-9;
const LABEL = 'Recipes options';
const OPTION_KEYS = new Set<string>(['seed', 'tags', 'library', 'overrides', 'rules', 'palette']);

/** Validates untrusted options and fills their defaults; throws `RangeError`. */
export function checkOptions(options: RecipesOptions): CheckedOptions {
	if (!isPlainRecord(options)) throw new RangeError(`${LABEL} must be a plain object`);
	assertAllowedKeys(options, OPTION_KEYS, LABEL);
	const { seed = DEFAULT_SEED, library = defaultRecipes, tags = [] }: RecipesOptions = options;
	const { overrides = {}, rules = {}, palette = {} }: RecipesOptions = options;
	if (typeof seed !== 'number' || !Number.isFinite(seed)) {
		throw new RangeError(`${LABEL} seed must be finite, got ${String(seed)}`);
	}
	assertRecipeLibrary(library);
	return {
		seed,
		library,
		tags: checkTags(library, tags),
		overrides: checkOverrides(overrides),
		rules: validateRules(rules),
		palette: validatePalette(palette, `${LABEL} palette`)
	};
}

/** Picks one recipe per slot in merge order; slots left as `'auto'` follow tags and seed. */
export function chooseRecipes(
	params: Readonly<RecipesParams>,
	options: CheckedOptions
): readonly Recipe[] {
	return options.library.slots.map((slot) => {
		const choice = params[slot];
		const chosen = choice === 'auto' ? undefined : options.library.find(slot, choice);
		return chosen ?? rollRecipe(slot, options);
	});
}

/** Merges params, rules and finishes of the chosen recipes into Envelope inputs. */
export function composePlan(
	chosen: readonly Recipe[],
	{ seed, overrides, rules, palette }: CheckedOptions
): RecipesPlan {
	const specs: Record<string, ParamSpec> = Object.assign({}, ...chosen.map(({ params }) => params));
	const sampled = Object.entries(specs).map(([key, spec]) => [key, sampleParam(key, spec, seed)]);
	return Object.freeze({
		facade: undefined,
		params: Object.freeze({ ...Object.fromEntries(sampled), ...overrides }),
		rules: validateRules(Object.assign({}, ...chosen.map((recipe) => recipe.rules), rules)),
		surfaces: mergePalette(chosen, palette)
	});
}

/** Merges names, tags and finishes of the chosen recipes. */
export function composePick(
	chosen: readonly Recipe[],
	{ seed, palette }: CheckedOptions
): RecipesPick {
	return Object.freeze({
		seed,
		picked: Object.freeze(
			Object.fromEntries(chosen.map(({ slot, name }) => [slot, name]))
		) as Readonly<RecipesParams>,
		tags: Object.freeze([...new Set(chosen.flatMap(({ tags }) => tags))]),
		palette: mergePalette(chosen, palette)
	});
}

/** Lays the authored `palette` over the finishes of the chosen recipes. */
function mergePalette(chosen: readonly Recipe[], palette: Palette): Palette {
	const finishes = Object.assign({}, ...chosen.map((recipe) => recipe.palette), palette);
	return validatePalette(finishes, `${LABEL} palette`);
}

/** Prefers recipes with the most requested tags, then the highest weighted score. */
function rollRecipe(slot: RecipeSlot, { library, tags, seed }: CheckedOptions): Recipe {
	const candidates = library.bySlot(slot);
	let best = candidates[0];
	let bestHits = -1;
	let bestScore = -1;
	for (const recipe of candidates) {
		const hits = tags.length ? recipe.tags.filter((tag) => tags.includes(tag)).length : 0;
		const score = aresScore(seed, slot, recipe);
		if (hits < bestHits || (hits === bestHits && score <= bestScore)) continue;
		best = recipe;
		bestHits = hits;
		bestScore = score;
	}
	return best;
}

/**
 * A-Res key `u^(1 / weight)`: the highest one wins with probability `weight / sum(weights)`,
 * whatever the catalog order, and stays stable when recipes are added.
 */
function aresScore(seed: number, slot: RecipeSlot, recipe: Recipe): number {
	const u = Math.max(MIN_UNIFORM, rng(hashSeed(seed, 'recipe-pick', `${slot}:${recipe.name}`))());
	return u ** (1 / (recipe.weight ?? 1));
}

function sampleParam(key: string, spec: ParamSpec, seed: number): EnvelopeValue {
	if (typeof spec !== 'object') return spec;
	const [min, max] = spec;
	const t = rng(hashSeed(seed, 'recipe-param', key))();
	return Math.round((min + t * (max - min)) * 1000) / 1000;
}

function checkTags(library: RecipeLibrary, tags: readonly string[]): readonly string[] {
	if (!Array.isArray(tags)) throw new RangeError(`${LABEL} tags must be an array`);
	for (const tag of tags) {
		if (!library.hasTag(tag)) throw new RangeError(`Unknown recipes tag '${String(tag)}'`);
	}
	return tags;
}

function checkOverrides(overrides: EnvelopeAttributes): EnvelopeAttributes {
	if (!isPlainRecord(overrides)) throw new RangeError(`${LABEL} overrides must be a plain object`);
	const checked: Record<string, EnvelopeValue> = {};
	for (const [key, value] of Object.entries(overrides)) {
		assertSafeKey(key, `${LABEL} overrides.${key}`);
		checked[key] = validatePrimitiveValue(value, `${LABEL} overrides.${key}`);
	}
	return checked;
}
