/**
 * Declarative `Envelope` grammar types: 5 spatial operations (`split`, `repeat`, `pick`, `stack`,
 * `part`), scope-preserving `use`, closed-vocabulary `when` predicates, GPU palette contracts,
 * and the `Ref` type guard.
 */

import { isPlainRecord } from '../value-validation.ts';
import type { EnvelopeAttributes, EnvelopeValue, ScopeContext } from './envelope-scope.ts';
import type { SizeToken } from './split-axis.ts';

/** Local scope axis: `'x'` along `u` (horizontal) or `'y'` along `v` (vertical). */
export type Axis = 'x' | 'y';

/** Explicit JSON reference to an authored parameter or inherited attribute. */
export type Ref = { readonly param: string } | { readonly attr: string };

/** Declarative metric, fractional, percentage, or referenced size. */
export type Size = SizeToken | Ref;

/** Named piece tuple `[label, size]` inside a split or repeat rule. */
export type Piece = readonly [label: string, size: Size];

/** Fit strategy for repeating rules. */
export type Fit = 'stretch' | 'module' | 'center' | 'pack';

/** Seed-scoping granularity for deterministic `pick` and `pack` variation (A6). */
export type Vary = 'unit' | 'wall' | 'floor' | 'bay' | 'each';

/** Inclusive numeric range test for `when`. */
export interface RangeTest {
	readonly min?: number;
	readonly max?: number;
}

/** Positive-integer modulo test (`value % mod === eq`) for `when`. */
export interface ModuloTest {
	readonly mod: number;
	readonly eq: number;
}

/** Predicate test matching an exact value, list of values, numeric range, or modulo. */
export type Predicate<T> = T | readonly T[] | (T extends number ? RangeTest | ModuloTest : never);

/** Closed-vocabulary rule guard over `ScopeContext` and inherited `attrs`. */
export type When = {
	readonly [K in keyof ScopeContext]?: Predicate<NonNullable<ScopeContext[K]>>;
} & {
	readonly attrs?: Readonly<Record<string, Predicate<EnvelopeValue>>>;
};

/** Shared guard and attribute-inheritance options on any rule. */
export interface RuleOptions {
	readonly when?: When;
	readonly role?: string;
	readonly attrs?: Readonly<Record<string, EnvelopeValue | Ref>>;
}

/** Single-pass axis split rule (`Label -> Split`). */
export interface SplitRule {
	readonly split: Axis;
	readonly parts: readonly Piece[];
	readonly clip?: boolean;
}

/** Repeating axis rule (`Label -> Repeat`), including datum floor grids, `pack`, and `stagger`. */
export interface RepeatRule {
	readonly repeat: Axis;
	readonly parts: readonly Piece[];
	readonly fit?: Fit;
	readonly minSize?: Size;
	readonly margin?: string;
	/** Upper sliver label for `datum: true` repeats (defaults to `margin` unless `'Plinth'`). */
	readonly topMargin?: string;
	readonly index?: 'floor' | 'bay';
	readonly datum?: boolean;
	/** Uses curved profile station bands for a single-part Y repeat without datum alignment. */
	readonly stations?: boolean;
	readonly vary?: Vary;
	/** Optional odd-floor offset along the repeat axis in meters, `%` of one cycle, or `Ref`. */
	readonly stagger?: Size;
}

/** One facade layer emitted by a `StackRule`, offset horizontally outward by `offset` meters. */
export interface StackLayer {
	/** Stable layer identifier appended to scope key (`@key`, A6). */
	readonly key: string;
	readonly use: string;
	readonly offset?: number | Ref;
	readonly when?: When;
	readonly attrs?: Readonly<Record<string, EnvelopeValue | Ref>>;
}

/** Multi-layer composition rule (`Label -> Stack`) for curtains, veils, and folded skins. */
export interface StackRule {
	readonly stack: readonly StackLayer[];
}

/** Deterministic weighted variant choice (`Label -> Pick`). */
export interface PickRule {
	readonly pick: readonly (readonly [label: string, weight: number])[];
	readonly vary?: Vary;
}

/** Scope-preserving forward (`Label -> Use`) keeping spatial keys stable (A6). */
export interface UseRule {
	readonly use: string;
}

/**
 * Closed vocabulary of terminal part kinds, measured in the leaf's local `(u, v, w)` frame (A9):
 * - `panel`: flat wall surface on the wall plane `w = 0`.
 * - `box`: solid from the wall plane out to `w = offset + depth`.
 * - `opening`: 9-slice framed opening; frame projects to `w = depth`, glazing sits at `w = -reveal`.
 * - `band`: like `box`, following the active profile ring mitre at corners.
 * - `spectrum`: terminal marker for spectrum shading, with no required fields.
 * - `void`: explicit open gap producing zero geometry.
 */
export type PartKind = 'panel' | 'box' | 'opening' | 'band' | 'void' | 'spectrum';

/** Numeric `PartRule` fields in meters (`offset`, `topOffset`, `endOffset` may be negative). */
export type PartNumber =
	| 'depth'
	| 'offset'
	| 'topOffset'
	| 'endOffset'
	| 'frame'
	| 'sill'
	| 'reveal';

/** Material-token `PartRule` fields. */
export type PartToken = 'material' | 'frameMaterial' | 'revealMaterial';

/** Semantic terminal part rule (`Label -> Part`) mapping to GPU batches and palette tokens. */
export type PartRule = {
	readonly part: PartKind;
	readonly asset?: string;
} & { readonly [K in PartNumber]?: number | Ref } & { readonly [K in PartToken]?: string | Ref };

/** Resolved terminal part attached to a leaf scope. */
export type PartOutput = {
	readonly part: PartKind;
	readonly role?: string;
	readonly asset?: string;
} & { readonly [K in PartNumber]?: number } & { readonly [K in PartToken]?: string };

/** One declarative grammar rule entry. */
export type Rule = RuleOptions &
	(SplitRule | RepeatRule | PickRule | StackRule | UseRule | PartRule);

/** Rule map mapping a label to one rule or an ordered list of guarded alternatives. */
export type RuleMap = Readonly<Record<string, Rule | readonly Rule[]>>;

/** Closed vocabulary of metric GPU surface patterns evaluated in TSL (A7, A8). */
export type SurfacePattern = 'none' | 'brick' | 'corrugated' | 'perforated' | 'formwork';

/** GPU surface finish for one logical material token (live A8 uniform data). */
export interface Finish {
	readonly color: number;
	readonly roughness?: number;
	readonly metalness?: number;
	/** Surface opacity in `[0, 1]` (values `< 1` render in the translucent glass/membrane pass). */
	readonly opacity?: number;
	readonly pattern?: SurfacePattern;
	/** Metric repeat pitch in meters (defaults per pattern). */
	readonly patternScale?: number;
	/** Pattern visual contrast in `[0, 1]` (default `0.35`). */
	readonly patternStrength?: number;
}

/** Live GPU material palette mapping logical token names to finishes. */
export type Palette = Readonly<Record<string, Finish>>;

/** Data-only architectural preset combining CPU params/rules with a GPU palette. */
export interface EnvelopePreset {
	readonly params: EnvelopeAttributes;
	readonly rules: RuleMap;
	readonly palette: Palette;
}

/** Type guard for explicit `{ param }` or `{ attr }` JSON references. */
export function isRef(value: unknown): value is Ref {
	if (!isPlainRecord(value)) return false;
	const keys = Object.keys(value);
	if (keys.length !== 1) return false;
	const target = (value as Record<string, unknown>)[keys[0]];
	return (
		(keys[0] === 'param' || keys[0] === 'attr') && typeof target === 'string' && target.length > 0
	);
}
