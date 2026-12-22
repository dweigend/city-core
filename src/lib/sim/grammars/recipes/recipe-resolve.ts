/**
 * Pure deterministic recipe composition: picks one recipe per orthogonal slot using explicit slot
 * choices or A6 name-hashed Efraimidis-Spirakis (2006) A-Res weighted reservoir scoring, samples
 * `[min, max]` parameter ranges and merges frozen `rules` and `palette`.
 *
 * @source Efraimidis & Spirakis (2006), "Weighted random sampling with a reservoir",
 *         Information Processing Letters 97(5), 181-185.
 */

import type { EnvelopeAttributes, EnvelopeValue } from '../../envelope/envelope-scope.ts';
import type { Palette, RuleMap } from '../../envelope/grammar-rules.ts';
import { validateRules } from '../../envelope/grammar-validate.ts';
import {
	assertAllowedKeys,
	assertSafeKey,
	validatePrimitiveValue
} from '../../envelope/grammar-when-validate.ts';
import { hashSeed, rng } from '../../seeded-random.ts';
import { isPlainRecord } from '../../value-validation.ts';
import { defaultRecipes } from './recipe-catalog.ts';
import { RecipeLibrary } from './recipe-library.ts';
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
export interface CheckedOptions {
	readonly seed: number;
	readonly tags: ReadonlySet<string>;
	readonly library: RecipeLibrary;
	readonly overrides: EnvelopeAttributes;
	readonly rules: RuleMap;
	readonly palette: Palette;
}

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
	if (!(library instanceof RecipeLibrary)) {
		throw new RangeError(`${LABEL} library must be recipes.library or an extension of it`);
	}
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
	{ library, tags, seed }: CheckedOptions
): readonly Recipe[] {
	return library.slots.map((slot) => {
		const choice = params[slot];
		const chosen = choice === 'auto' ? undefined : library.find(slot, choice);
		return chosen ?? rollRecipe(library, slot, tags, seed);
	});
}

/** Merges params and rules of the chosen recipes into Envelope inputs. */
export function composePlan(
	chosen: readonly Recipe[],
	{ seed, overrides, rules }: CheckedOptions
): RecipesPlan {
	const specs: Record<string, ParamSpec> = Object.assign({}, ...chosen.map(({ params }) => params));
	const sampled = Object.entries(specs).map(([key, spec]) => [key, sampleParam(key, spec, seed)]);
	return Object.freeze({
		facade: undefined,
		params: Object.freeze({ ...Object.fromEntries(sampled), ...overrides }),
		rules: validateRules(Object.assign({}, ...chosen.map((recipe) => recipe.rules), rules))
	});
}

/** Merges names, tags and finishes of the chosen recipes. */
export function composePick(
	chosen: readonly Recipe[],
	{ seed, palette }: CheckedOptions
): RecipesPick {
	const finishes = Object.assign({}, ...chosen.map((recipe) => recipe.palette), palette);
	return Object.freeze({
		seed,
		picked: Object.freeze(
			Object.fromEntries(chosen.map(({ slot, name }) => [slot, name]))
		) as Readonly<RecipesParams>,
		tags: Object.freeze([...new Set(chosen.flatMap(({ tags }) => tags))]),
		palette: validatePalette(finishes, `${LABEL} palette`)
	});
}

function rollRecipe(
	library: RecipeLibrary,
	slot: RecipeSlot,
	requestedTags: ReadonlySet<string>,
	seed: number
): Recipe {
	const candidates = library.bySlot(slot);
	let best = candidates[0];
	let bestHits = -1;
	let bestScore = -1;
	for (const recipe of candidates) {
		const hits = countTagHits(recipe.tags, requestedTags);
		const score = aresScore(seed, slot, recipe);
		if (hits > bestHits || (hits === bestHits && score > bestScore)) {
			best = recipe;
			bestHits = hits;
			bestScore = score;
		}
	}
	return best;
}

/**
 * Efraimidis-Spirakis (2006) A-Res weighted reservoir key `k_i = u_i^(1 / w_i)`.
 * Selecting `argmax_i k_i` yields exact weighted probabilities `w_i / sum(w)` independently of
 * catalog ordering while staying A6-stable under recipe additions keyed by `slot:recipe.name`.
 */
function aresScore(seed: number, slot: RecipeSlot, recipe: Recipe): number {
	const u = Math.max(MIN_UNIFORM, rng(hashSeed(seed, 'recipe-pick', `${slot}:${recipe.name}`))());
	return u ** (1 / (recipe.weight ?? 1));
}

function countTagHits(tags: readonly string[], requested: ReadonlySet<string>): number {
	let hits = 0;
	for (const tag of tags) if (requested.has(tag)) hits++;
	return hits;
}

function sampleParam(key: string, spec: ParamSpec, seed: number): EnvelopeValue {
	if (!isParamRange(spec)) return spec;
	const [min, max] = spec;
	const t = rng(hashSeed(seed, 'recipe-param', key))();
	return Math.round((min + t * (max - min)) * 1000) / 1000;
}

function isParamRange(spec: ParamSpec): spec is readonly [number, number] {
	return Array.isArray(spec);
}

function checkTags(library: RecipeLibrary, tags: readonly string[]): ReadonlySet<string> {
	if (!Array.isArray(tags)) throw new RangeError(`${LABEL} tags must be an array`);
	for (const tag of tags) {
		if (!library.hasTag(tag)) throw new RangeError(`Unknown recipes tag '${String(tag)}'`);
	}
	return new Set(tags);
}

function checkOverrides(overrides: EnvelopeAttributes): EnvelopeAttributes {
	if (!isPlainRecord(overrides)) {
		throw new RangeError(`${LABEL} overrides must be a plain object`);
	}
	const checked: Record<string, EnvelopeValue> = {};
	for (const [key, value] of Object.entries(overrides)) {
		assertSafeKey(key, `${LABEL} overrides.${key}`);
		checked[key] = validatePrimitiveValue(value, `${LABEL} overrides.${key}`);
	}
	return checked;
}
