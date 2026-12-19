/**
 * Discrete bay-packing (`fit: 'pack'`) and floor/bay index patching for `grammar-repeat.ts`.
 */

import { hashSeed } from '../seeded-random.ts';
import { divideFacadeIntoBays } from './divide-bays.ts';
import {
	type EnvelopeAttributes,
	type Scope,
	type ScopeContext,
	sliceScope
} from './envelope-scope.ts';
import { resolveMeters, variationKey } from './grammar-eval.ts';
import type { RepeatRule } from './grammar-rules.ts';

const EPSILON = 1e-6;
const DEFAULT_MAX_SCOPES = 20_000;

/** Packs discrete bay widths onto `scope` using `divideFacadeIntoBays` and centers margins. */
export function applyPack(
	scope: Scope,
	rule: RepeatRule,
	params: EnvelopeAttributes,
	seed: number,
	span: number,
	margin: string,
	maxScopes = DEFAULT_MAX_SCOPES
): readonly Scope[] {
	const axis = rule.repeat;
	const widths = resolvePackWidths(scope, rule, params);
	let maxWidth = 0;
	for (let i = 0; i < widths.length; i++) {
		if (widths[i] > maxWidth) maxWidth = widths[i];
	}
	if (maxWidth > EPSILON && Math.floor(span / maxWidth) > maxScopes) {
		throw new RangeError(`Envelope derivation exceeded ${maxScopes} scopes; check repeat sizes`);
	}
	const key = variationKey(scope, rule.vary ?? 'wall');
	const packed = divideFacadeIntoBays(span, widths, {
		seed: hashSeed(seed, scope.label, key),
		shuffle: true
	});
	const left = packed.remainder / 2;
	const right = packed.remainder - left;
	const marginCount = (left > EPSILON ? 1 : 0) + (right > EPSILON ? 1 : 0);
	if (packed.bayIndices.length + marginCount > maxScopes) {
		throw new RangeError(`Envelope derivation exceeded ${maxScopes} scopes; check repeat sizes`);
	}
	return buildPackedScopes(scope, rule, axis, widths, packed.bayIndices, left, right, margin);
}

/** Builds a `floor` or `bay` index patch for `sliceScope`. */
export function indexPatch(
	index: 'floor' | 'bay' | undefined,
	i: number,
	count: number
): Partial<ScopeContext> | undefined {
	if (index === 'floor') {
		const fromTop = count - 1 - i;
		return { floor: i, floorFromTop: fromTop, isTierTop: fromTop === 0 };
	}
	if (index === 'bay') return { bay: i, bayFromEnd: count - 1 - i };
	return undefined;
}

function buildPackedScopes(
	scope: Scope,
	rule: RepeatRule,
	axis: 'x' | 'y',
	widths: Float64Array,
	indices: Uint32Array,
	left: number,
	right: number,
	margin: string
): readonly Scope[] {
	const out: Scope[] = [];
	let cursor = 0;
	if (left > EPSILON) {
		out.push(sliceScope(scope, { axis, offset: 0, extent: left, label: margin, slot: 'lead' }));
		cursor = left;
	}
	cursor = emitPackedBays(out, scope, rule, widths, indices, cursor);
	if (right > EPSILON) {
		out.push(
			sliceScope(scope, { axis, offset: cursor, extent: right, label: margin, slot: 'trail' })
		);
	}
	return out;
}

function resolvePackWidths(
	scope: Scope,
	rule: RepeatRule,
	params: EnvelopeAttributes
): Float64Array {
	return Float64Array.from(rule.parts, ([label, size]) => {
		const meters = resolveMeters(size, scope, params, `${scope.label}.${label}`);
		if (meters <= EPSILON) {
			throw new RangeError(`Pack rule '${scope.label}.${label}' width must be > 0`);
		}
		return meters;
	});
}

function emitPackedBays(
	out: Scope[],
	scope: Scope,
	rule: RepeatRule,
	widths: Float64Array,
	indices: Uint32Array,
	startCursor: number
): number {
	let cursor = startCursor;
	for (let i = 0; i < indices.length; i++) {
		const index = indices[i];
		const extent = widths[index];
		out.push(
			sliceScope(scope, {
				axis: rule.repeat,
				offset: cursor,
				extent,
				label: rule.parts[index][0],
				slot: i,
				contextPatch: indexPatch(rule.index, i, indices.length)
			})
		);
		cursor += extent;
	}
	return cursor;
}
