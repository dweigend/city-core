/**
 * Contracts of the 5-slot recipe layer above `Envelope` (A1). Recipes are JSON-safe data (A3) and
 * every combination of the slots resolves.
 */

import type { EnvelopeAttributes, EnvelopeValue } from '../../envelope/envelope-scope.ts';
import type { Palette, RuleMap } from '../../envelope/grammar-rules.ts';
import type { GrammarPlan } from '../facade/facade-types.ts';
import type { RecipeLibrary } from './recipe-library.ts';
import type { RecipesParams } from './recipes-params.ts';

/** Five orthogonal architectural composition slots merged in fixed order. */
export type RecipeSlot = keyof RecipesParams;

/** Default slot merge order from macro structure to outer skin and surface finish. */
export const DEFAULT_RECIPE_SLOTS: readonly RecipeSlot[] = Object.freeze([
	'typology',
	'construction',
	'detail',
	'layer',
	'palette'
]);

/** Inclusive parameter range sampled deterministically per seed (A6). */
export type ParamRange = readonly [min: number, max: number];

/** Authored recipe parameter: fixed JSON value or deterministic `[min, max]` range. */
export type ParamSpec = EnvelopeValue | ParamRange;

/** One pure-data compositional fragment belonging to a single `RecipeSlot`. */
export interface Recipe {
	/** Unique stable identifier used for A6 deterministic hashing (never array index). */
	readonly name: string;
	readonly slot: RecipeSlot;
	readonly tags: readonly string[];
	/** Positive relative selection weight for `'auto'` A-Res rolls (default `1`). */
	readonly weight?: number;
	readonly params?: Readonly<Record<string, ParamSpec>>;
	readonly rules?: RuleMap;
	readonly palette?: Palette;
}

/**
 * Options of `recipes.resolve()` and `recipes.pick()`. Pass the same object to both so the plan
 * and the palette belong together.
 */
export interface RecipesOptions {
	/** Finite seed of open slots and sampled params (default `1`), usually `envelope.seed`. */
	readonly seed?: number;
	/** Tags preferred by every slot left as `'auto'`. */
	readonly tags?: readonly string[];
	/** Catalog to choose from (default `recipes.library`). */
	readonly library?: RecipeLibrary;
	/** Envelope params that replace sampled ones; only `resolve()` returns them. */
	readonly overrides?: EnvelopeAttributes;
	/** Rules merged over the picked recipes; only `resolve()` returns them. */
	readonly rules?: RuleMap;
	/** Finishes merged over the picked palette. */
	readonly palette?: Palette;
}

/** Envelope inputs of one composed facade; spread into `new Envelope({...})`. */
export interface RecipesPlan extends GrammarPlan {
	/** Clears the mesh grammar of an Envelope that switches to these rules. */
	readonly facade: undefined;
	/** The merged palette of `pick()`, so every Envelope keeps its own colors. */
	readonly surfaces: Palette;
}

/** Recipes behind a plan, for readouts and live edits of `Envelope.surfaces`. */
export interface RecipesPick {
	readonly seed: number;
	/** Name of the chosen recipe per slot. */
	readonly picked: Readonly<RecipesParams>;
	/** Tags of all chosen recipes without duplicates. */
	readonly tags: readonly string[];
	/** Complete merged finishes. */
	readonly palette: Palette;
}
