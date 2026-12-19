/**
 * Cyclic repeat expansion helpers for `grammar-derive.ts` (`datum`, `stretch`, `module`,
 * `center`), delegating discrete `pack` to `grammar-pack.ts`. Includes smooth-facet stagger.
 */

import { splitDatumFloors } from './envelope-datum.ts';
import { type EnvelopeAttributes, type Scope, sliceScope } from './envelope-scope.ts';
import { resolveMeters, resolveSize } from './grammar-eval.ts';
import { applyPack, indexPatch } from './grammar-pack.ts';
import type { Piece, RepeatRule } from './grammar-rules.ts';
import { MODE_ABS, MODE_FLEX, MODE_REL, splitAxis } from './split-axis.ts';

const EPSILON = 1e-6;
const DEFAULT_MAX_SCOPES = 20_000;
const NO_STAGGER = Object.freeze({ lead: 0, trail: 0, rotate: false });

/** Encodes declarative `Piece[]` sizes against the active scope and params. */
export function encodePieces(
	parts: readonly Piece[],
	scope: Scope,
	params: EnvelopeAttributes
): { modes: Uint8Array; values: Float64Array } {
	const modes = new Uint8Array(parts.length);
	const values = new Float64Array(parts.length);
	for (let i = 0; i < parts.length; i++) {
		const parsed = resolveSize(parts[i][1], scope, params, `${scope.label}.${parts[i][0]}`);
		modes[i] = parsed.mode;
		values[i] = parsed.value;
	}
	return { modes, values };
}

/** Expands a `RepeatRule` (`datum`, `stretch`, `module`, `center`, or `pack`) on `scope`. */
export function applyRepeat(
	scope: Scope,
	rule: RepeatRule,
	params: EnvelopeAttributes,
	seed: number,
	datum: number,
	maxScopes = DEFAULT_MAX_SCOPES
): readonly Scope[] | null {
	const span = rule.repeat === 'x' ? scope.context.span : scope.context.height;
	if (!meetsMinSize(scope, rule, params, span)) return null;
	const margin = rule.margin ?? (rule.datum ? 'Plinth' : 'Margin');
	if (rule.datum) return applyDatumRepeat(scope, rule, params, datum, margin, maxScopes);
	const fit = rule.fit ?? 'stretch';
	if (fit === 'pack') return applyPack(scope, rule, params, seed, span, margin, maxScopes);
	return applyCyclicRepeat(scope, rule, params, span, fit, margin, maxScopes);
}

function meetsMinSize(
	scope: Scope,
	rule: RepeatRule,
	params: EnvelopeAttributes,
	span: number
): boolean {
	if (rule.minSize === undefined) return true;
	const minMeters = resolveMeters(rule.minSize, scope, params, `${scope.label}.minSize`);
	return span >= minMeters - EPSILON;
}

function applyDatumRepeat(
	scope: Scope,
	rule: RepeatRule,
	params: EnvelopeAttributes,
	datum: number,
	margin: string,
	maxScopes: number
): readonly Scope[] {
	const [label, rawStep] = rule.parts[0];
	const floorStep = resolveMeters(rawStep, scope, params, `${scope.label}.${label}`);
	const topMargin = rule.topMargin ?? (margin !== 'Plinth' ? margin : 'TopMargin');
	return splitDatumFloors(scope, { datum, floorStep, label, margin, topMargin, maxScopes });
}

function applyCyclicRepeat(
	scope: Scope,
	rule: RepeatRule,
	params: EnvelopeAttributes,
	span: number,
	fit: string,
	margin: string,
	maxScopes: number
): readonly Scope[] {
	const { modes, values } = encodePieces(rule.parts, scope, params);
	if (fit === 'stretch' && !modes.includes(MODE_FLEX)) promoteAbsToFlex(modes);
	const stagger = resolveStagger(scope, rule, params, span, modes, values, fit, maxScopes);
	const activeParts = stagger.rotate ? [...rule.parts.slice(1), rule.parts[0]] : rule.parts;
	const active = stagger.rotate ? rotateEncoded(modes, values) : { modes, values };
	const innerSpan = span - stagger.lead - stagger.trail;
	const result = splitAxis(innerSpan, active.modes, active.values, {
		repeat: true,
		clip: fit === 'stretch',
		maxPieces: maxScopes
	});
	const used =
		result.count > 0 ? result.offsets[result.count - 1] + result.sizes[result.count - 1] : 0;
	const leftover = Math.max(0, innerSpan - used);
	const extraLead = fit === 'center' && leftover > EPSILON ? leftover / 2 : 0;
	const shift = stagger.lead + extraLead;
	const trailing = stagger.trail + (fit === 'stretch' ? 0 : leftover - extraLead);
	const marginCount = (shift > EPSILON ? 1 : 0) + (trailing > EPSILON ? 1 : 0);
	if (result.count + marginCount > maxScopes) {
		throw new RangeError(`Envelope derivation exceeded ${maxScopes} scopes; check repeat sizes`);
	}
	return emitRepeatedScopes(scope, rule, activeParts, result, used, shift, trailing, margin);
}

function promoteAbsToFlex(modes: Uint8Array): void {
	for (let i = 0; i < modes.length; i++) {
		if (modes[i] === MODE_ABS) modes[i] = MODE_FLEX;
	}
}

function resolveStagger(
	scope: Scope,
	rule: RepeatRule,
	params: EnvelopeAttributes,
	span: number,
	modes: Uint8Array,
	values: Float64Array,
	fit: string,
	maxPieces: number
): { readonly lead: number; readonly trail: number; readonly rotate: boolean } {
	if (rule.stagger === undefined) return NO_STAGGER;
	const parsed = resolveSize(rule.stagger, scope, params, `${scope.label}.stagger`);
	if (parsed.value <= EPSILON) return NO_STAGGER;
	const base = splitAxis(span, modes, values, {
		repeat: true,
		clip: fit === 'stretch',
		maxPieces
	});
	const cycles = Math.floor(base.count / rule.parts.length);
	if (cycles < 2) {
		const parity = ((scope.context.floor ?? 0) + scope.context.edgeIndex) & 1;
		return {
			lead: 0,
			trail: 0,
			rotate: scope.context.smoothEdge && rule.parts.length >= 2 && parity === 1
		};
	}
	if (((scope.context.floor ?? 0) & 1) === 0) return NO_STAGGER;
	const pitch =
		fit === 'stretch'
			? span / cycles
			: (base.offsets[base.count - 1] + base.sizes[base.count - 1]) / cycles;
	const rawShift = parsed.mode === MODE_REL ? pitch * parsed.value : parsed.value;
	if (rawShift <= EPSILON) return NO_STAGGER;
	const lead = ((rawShift % pitch) + pitch) % pitch;
	if (lead <= EPSILON || lead >= span - EPSILON) return NO_STAGGER;
	return { lead, trail: fit === 'stretch' ? Math.max(0, pitch - lead) : 0, rotate: false };
}

function rotateEncoded(
	modes: Uint8Array,
	values: Float64Array
): { modes: Uint8Array; values: Float64Array } {
	const count = modes.length;
	const nextModes = new Uint8Array(count);
	const nextValues = new Float64Array(count);
	for (let i = 0; i < count; i++) {
		const src = (i + 1) % count;
		nextModes[i] = modes[src];
		nextValues[i] = values[src];
	}
	return { modes: nextModes, values: nextValues };
}

function emitRepeatedScopes(
	scope: Scope,
	rule: RepeatRule,
	parts: readonly Piece[],
	result: ReturnType<typeof splitAxis>,
	used: number,
	shift: number,
	trailing: number,
	margin: string
): readonly Scope[] {
	const axis = rule.repeat;
	const out: Scope[] = [];
	if (shift > EPSILON) {
		out.push(sliceScope(scope, { axis, offset: 0, extent: shift, label: margin, slot: 'lead' }));
	}
	for (let i = 0; i < result.count; i++) {
		out.push(
			sliceScope(scope, {
				axis,
				offset: shift + result.offsets[i],
				extent: result.sizes[i],
				label: parts[result.partIndices[i]][0],
				slot: i,
				contextPatch: indexPatch(rule.index, i, result.count)
			})
		);
	}
	if (trailing > EPSILON) {
		out.push(
			sliceScope(scope, {
				axis,
				offset: shift + used,
				extent: trailing,
				label: margin,
				slot: 'trail'
			})
		);
	}
	return out;
}
