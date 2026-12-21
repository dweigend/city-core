/**
 * Pure deterministic recipe resolver: picks one recipe per orthogonal slot using explicit slot
 * choices or A6 name-hashed Efraimidis-Spirakis (2006) A-Res weighted reservoir scoring, samples
 * `[min, max]` parameter ranges, and returns deep-cloned frozen `rules` and `palette`.
 *
 * @source Efraimidis & Spirakis (2006), "Weighted random sampling with a reservoir",
 *         Information Processing Letters 97(5), 181-185.
 */

import type { EnvelopeAttributes, EnvelopeValue } from '../../envelope/envelope-scope.ts';
import type { Finish, Palette, Rule, RuleMap } from '../../envelope/grammar-rules.ts';
import { validateRules } from '../../envelope/grammar-validate.ts';
import {
	assertAllowedKeys,
	assertSafeKey,
	validatePrimitiveValue
} from '../../envelope/grammar-when-validate.ts';
import { hashSeed, rng } from '../../seeded-random.ts';
import { isPlainRecord } from '../../value-validation.ts';
import type { RecipeLibrary } from './recipe-library.ts';
import { validatePalette } from './recipe-palettes.ts';
import type { ParamSpec, Recipe, RecipeQuery, RecipeSlot, ResolvedRecipe } from './recipe-types.ts';

const DEFAULT_SEED = 1;
const MIN_UNIFORM = 1e-9;
const QUERY_KEYS = new Set<string>(['slots', 'tags', 'seed', 'overrides', 'rules', 'palette']);

/**
 * Resolves a `RecipeQuery` against `library` into concrete `Envelope` inputs and a live GPU
 * `Palette`. Every slot accepts `'auto'` or an explicit recipe name/tag with zero failed combos.
 */
export function resolveRecipe(library: RecipeLibrary, query: RecipeQuery = {}): ResolvedRecipe {
	validateQueryObject(query);
	const seed = query.seed === undefined ? DEFAULT_SEED : query.seed;
	if (typeof seed !== 'number' || !Number.isFinite(seed)) {
		throw new RangeError(`RecipeQuery seed must be finite, got ${String(seed)}`);
	}
	const slots = validateQuerySlots(library, query.slots);
	const requestedTags = normalizeTags(library, query.tags);
	const extraRules = query.rules !== undefined ? validateRules(query.rules) : undefined;
	const extraPalette =
		query.palette !== undefined ? validatePalette(query.palette, 'RecipeQuery.palette') : undefined;
	const chosen = library.slots.map((slot) =>
		pickSlotRecipe(library, slot, slots.get(slot), requestedTags, seed)
	);
	return assembleResolved(chosen, seed, query.overrides, extraRules, extraPalette);
}

function assembleResolved(
	chosen: readonly Recipe[],
	seed: number,
	overrides: EnvelopeAttributes | undefined,
	extraRules: RuleMap | undefined,
	extraPalette: Palette | undefined
): ResolvedRecipe {
	const picked = {} as Record<RecipeSlot, string>;
	const tagSet = new Set<string>();
	const paramSpecs: Record<string, ParamSpec> = {};
	const mergedRules: Record<string, Rule | readonly Rule[]> = {};
	const mergedPalette: Record<string, Finish> = {};

	for (const recipe of chosen) {
		picked[recipe.slot] = recipe.name;
		for (const tag of recipe.tags) tagSet.add(tag);
		if (recipe.params) Object.assign(paramSpecs, recipe.params);
		if (recipe.rules) Object.assign(mergedRules, recipe.rules);
		if (recipe.palette) Object.assign(mergedPalette, recipe.palette);
	}
	if (extraRules) Object.assign(mergedRules, extraRules);
	if (extraPalette) Object.assign(mergedPalette, extraPalette);

	const params = resolveParams(paramSpecs, seed, overrides);
	const rules = validateRules(mergedRules);
	const palette = validatePalette(mergedPalette, 'ResolvedRecipe.palette');
	return Object.freeze({
		seed,
		picked: Object.freeze(picked),
		tags: Object.freeze([...tagSet]),
		envelope: Object.freeze({ facade: undefined, params, rules }),
		palette
	});
}

function validateQueryObject(query: unknown): void {
	if (!isPlainRecord(query)) {
		throw new RangeError('RecipeQuery must be a plain object');
	}
	assertAllowedKeys(query, QUERY_KEYS, 'RecipeQuery');
}

function validateQuerySlots(
	library: RecipeLibrary,
	raw: RecipeQuery['slots']
): Map<RecipeSlot, string> {
	const out = new Map<RecipeSlot, string>();
	if (raw === undefined) return out;
	if (!isPlainRecord(raw)) {
		throw new RangeError('RecipeQuery.slots must be a plain object');
	}
	const knownSlots = new Set<string>(library.slots);
	for (const [slot, choice] of Object.entries(raw)) {
		if (!knownSlots.has(slot)) {
			throw new RangeError(`Unknown recipe slot '${slot}'`);
		}
		if (choice === undefined) continue;
		if (typeof choice !== 'string' || choice.length === 0) {
			throw new RangeError(`RecipeQuery.slots.${slot} must be a non-empty string`);
		}
		out.set(slot as RecipeSlot, choice);
	}
	return out;
}

function pickSlotRecipe(
	library: RecipeLibrary,
	slot: RecipeSlot,
	choice: string | undefined,
	requestedTags: ReadonlySet<string>,
	seed: number
): Recipe {
	const candidates = library.bySlot(slot);
	if (choice !== undefined && choice !== 'auto') {
		const exact = candidates.find(
			(recipe) => recipe.name === choice || recipe.tags.includes(choice)
		);
		if (!exact) throw new RangeError(`Unknown recipe '${choice}' for slot '${slot}'`);
		return exact;
	}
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

function normalizeTags(
	library: RecipeLibrary,
	raw: readonly string[] | undefined
): ReadonlySet<string> {
	const tags = new Set<string>();
	if (raw === undefined) return tags;
	if (!Array.isArray(raw)) throw new RangeError('RecipeQuery.tags must be an array');
	for (const tag of raw) {
		if (typeof tag !== 'string' || tag.length === 0) {
			throw new RangeError('RecipeQuery tags must be non-empty strings');
		}
		if (!library.hasTag(tag)) throw new RangeError(`Unknown recipe tag '${tag}'`);
		tags.add(tag);
	}
	return tags;
}

function countTagHits(tags: readonly string[], requested: ReadonlySet<string>): number {
	let hits = 0;
	for (const tag of tags) if (requested.has(tag)) hits++;
	return hits;
}

function isParamRange(spec: ParamSpec): spec is readonly [number, number] {
	return Array.isArray(spec);
}

function resolveParams(
	specs: Readonly<Record<string, ParamSpec>>,
	seed: number,
	overrides: EnvelopeAttributes | undefined
): EnvelopeAttributes {
	const out: Record<string, EnvelopeValue> = {};
	for (const [key, spec] of Object.entries(specs)) {
		if (isParamRange(spec)) {
			const t = rng(hashSeed(seed, 'recipe-param', key))();
			out[key] = Math.round((spec[0] + t * (spec[1] - spec[0])) * 1000) / 1000;
		} else {
			out[key] = spec;
		}
	}
	if (overrides !== undefined) applyOverrides(out, overrides);
	return Object.freeze(out);
}

function applyOverrides(out: Record<string, EnvelopeValue>, overrides: EnvelopeAttributes): void {
	if (!isPlainRecord(overrides)) {
		throw new RangeError('RecipeQuery.overrides must be a plain object');
	}
	for (const [key, value] of Object.entries(overrides)) {
		assertSafeKey(key, `RecipeQuery.overrides.${key}`);
		out[key] = validatePrimitiveValue(value, `RecipeQuery.overrides.${key}`);
	}
}
