/**
 * Neutral data contracts for the orthogonal 5-slot compositional recipe layer.
 * Sits strictly above `Envelope` (A1): recipes are JSON-safe data (A3) with zero `forbids`
 * so every combination of `typology`, `construction`, `detail`, `layer`, and `palette` resolves.
 */

import type { EnvelopeAttributes, EnvelopeValue } from '../../envelope/envelope-scope.ts';
import type { Palette, RuleMap } from '../../envelope/grammar-rules.ts';

/** Five orthogonal architectural composition slots merged in fixed order. */
export type RecipeSlot = 'typology' | 'construction' | 'detail' | 'layer' | 'palette';

/** Default slot merge order from macro structure to outer skin and surface finish. */
export const DEFAULT_RECIPE_SLOTS: readonly RecipeSlot[] = Object.freeze([
	'typology',
	'construction',
	'detail',
	'layer',
	'palette'
]);

/** Inclusive numeric parameter range `[min, max]` sampled deterministically per seed (A6). */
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

/** High-level authoring query resolved deterministically by `grammars.recipes.resolve` (A3 inputs). */
export interface RecipeQuery {
	/** Explicit slot selections (`'auto'` or omitted lets the seed roll deterministically). */
	readonly slots?: Readonly<Partial<Record<RecipeSlot, string>>>;
	/** Optional tag preferences applied to any slot left as `'auto'`. */
	readonly tags?: readonly string[];
	readonly seed?: number;
	/** Explicit parameter overrides winning over sampled recipe ranges. */
	readonly overrides?: EnvelopeAttributes;
	/** Optional rule overrides merged on top of the resolved recipe rules. */
	readonly rules?: RuleMap;
	/** Optional palette overrides merged on top of the resolved recipe palette. */
	readonly palette?: Palette;
}

/** Deterministic output of `grammars.recipes.resolve`, ready to feed `Envelope` and `renderer.envelopeStyle`. */
export interface ResolvedRecipe {
	readonly seed: number;
	readonly picked: Readonly<Record<RecipeSlot, string>>;
	readonly tags: readonly string[];
	readonly envelope: {
		/** Clears the mesh grammar of an Envelope that switches to these rules. */
		readonly facade: undefined;
		readonly params: EnvelopeAttributes;
		readonly rules: RuleMap;
	};
	readonly palette: Palette;
}
