/**
 * Recursive derivation engine for `Envelope` rules (`split`, `repeat`, `pick`, `stack`, `use`, `part`).
 * Produces complete non-overlapping depth cuts (`levels`) and final leaf scopes (`leaves`).
 */

import {
	attachPart,
	type EnvelopeAttributes,
	forwardScope,
	type Scope,
	sliceScope,
	stackScope
} from './envelope-scope.ts';
import {
	inheritAttrs,
	matchesWhen,
	matchRule,
	pickWeighted,
	resolveValue
} from './grammar-eval.ts';
import { resolvePart } from './grammar-part.ts';
import { applyRepeat, encodePieces } from './grammar-repeat.ts';
import type { Rule, RuleMap, SplitRule, StackLayer, StackRule } from './grammar-rules.ts';
import { splitAxis } from './split-axis.ts';

/** Derived depth cuts plus terminal leaves for an `Envelope`. */
export interface DerivationResult {
	readonly leaves: readonly Scope[];
	/** Complete non-overlapping scope cuts at each depth `0..maxDepth`. */
	readonly levels: readonly (readonly Scope[])[];
}

/** Inputs passed to `deriveEnvelope`. */
export interface DeriveOptions {
	readonly roots: readonly Scope[];
	readonly rules: RuleMap;
	readonly params: EnvelopeAttributes;
	readonly seed: number;
	readonly datum: number;
}

/** Maximum emitted scope budget enforced before allocation across a derivation level. */
export const MAX_SCOPES = 20_000;
const MAX_DEPTH = 24;

/** Evaluates a validated `RuleMap` breadth-first by depth until all scopes terminate. */
export function deriveEnvelope(opts: DeriveOptions): DerivationResult {
	if (opts.roots.length > MAX_SCOPES) {
		throw new RangeError(`Envelope derivation exceeded ${MAX_SCOPES} scopes; check volume`);
	}
	const levels: (readonly Scope[])[] = [Object.freeze([...opts.roots])];
	let current = opts.roots;

	for (let depth = 0; depth < MAX_DEPTH; depth++) {
		const step = stepLevel(current, opts);
		if (!step.expanded) return Object.freeze({ leaves: current, levels: Object.freeze(levels) });
		current = Object.freeze(step.next);
		levels.push(current);
	}
	throw new RangeError(
		`Envelope derivation exceeded max depth (${MAX_DEPTH}); check for rule cycles`
	);
}

function stepLevel(
	current: readonly Scope[],
	opts: DeriveOptions
): { next: Scope[]; expanded: boolean } {
	const next: Scope[] = [];
	let expanded = false;
	for (const scope of current) {
		const result = expandSingleScope(scope, opts, MAX_SCOPES - next.length);
		if (result) {
			appendScopes(next, result);
			expanded = true;
			continue;
		}
		if (next.length + 1 > MAX_SCOPES) {
			throw new RangeError(`Envelope derivation exceeded ${MAX_SCOPES} scopes; check repeat sizes`);
		}
		next.push(scope);
	}
	return { next, expanded };
}

function appendScopes(next: Scope[], batch: readonly Scope[]): void {
	if (next.length + batch.length > MAX_SCOPES) {
		throw new RangeError(`Envelope derivation exceeded ${MAX_SCOPES} scopes; check repeat sizes`);
	}
	for (const child of batch) next.push(child);
}

function expandSingleScope(
	scope: Scope,
	opts: DeriveOptions,
	budget: number
): readonly Scope[] | null {
	if (scope.part) return null;
	const entry = Object.hasOwn(opts.rules, scope.label) ? opts.rules[scope.label] : undefined;
	const rule = matchRule(scope, entry);
	if (!rule) return null;
	return expandScope(scope, rule, opts.params, opts.seed, opts.datum, budget);
}

function expandScope(
	scope: Scope,
	rule: Rule,
	params: EnvelopeAttributes,
	seed: number,
	datum: number,
	budget: number
): readonly Scope[] | null {
	const attrs = inheritAttrs(scope, rule, params);
	const active = attrs === scope.attrs ? scope : Object.freeze({ ...scope, attrs });
	if ('split' in rule) return applySplit(active, rule, params, budget);
	if ('repeat' in rule) return applyRepeat(active, rule, params, seed, datum, budget);
	if ('pick' in rule) return [forwardScope(active, pickWeighted(rule, active, seed), attrs)];
	if ('stack' in rule) return applyStack(active, rule, params, budget);
	if ('use' in rule) return [forwardScope(active, rule.use, attrs)];
	return [attachPart(active, resolvePart(active, rule, params), attrs)];
}

function applyStack(
	scope: Scope,
	rule: StackRule,
	params: EnvelopeAttributes,
	budget: number
): readonly Scope[] {
	const out: Scope[] = [];
	for (const layer of rule.stack) {
		if (layer.when && !matchesWhen(scope, layer.when)) continue;
		if (out.length + 1 > budget) {
			throw new RangeError(`Envelope derivation exceeded ${MAX_SCOPES} scopes; check stack rules`);
		}
		const offset = resolveLayerOffset(scope, layer, params);
		const attrs = inheritAttrs(scope, layer, params);
		out.push(stackScope(scope, { label: layer.use, layerKey: layer.key, offset, attrs }));
	}
	return out;
}

function resolveLayerOffset(scope: Scope, layer: StackLayer, params: EnvelopeAttributes): number {
	if (layer.offset === undefined) return 0;
	const raw = resolveValue(layer.offset, scope, params, `${scope.label}@${layer.key}.offset`);
	if (typeof raw !== 'number' || !Number.isFinite(raw)) {
		throw new RangeError(`Stack layer '${scope.label}@${layer.key}.offset' must be finite`);
	}
	return raw;
}

function applySplit(
	scope: Scope,
	rule: SplitRule,
	params: EnvelopeAttributes,
	budget: number
): readonly Scope[] {
	const axis = rule.split;
	const span = axis === 'x' ? scope.context.span : scope.context.height;
	const { modes, values } = encodePieces(rule.parts, scope, params);
	const result = splitAxis(span, modes, values, {
		repeat: false,
		clip: rule.clip ?? true,
		maxPieces: budget
	});
	const out: Scope[] = [];
	for (let i = 0; i < result.count; i++) {
		const partIndex = result.partIndices[i];
		out.push(
			sliceScope(scope, {
				axis,
				offset: result.offsets[i],
				extent: result.sizes[i],
				label: rule.parts[partIndex][0],
				slot: partIndex
			})
		);
	}
	return out;
}
