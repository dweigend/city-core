/**
 * Datum-bound vertical floor subdivision: aligns floors to `datum + floor * floorHeight`
 * without stretching, emits variable `margin` below datum, and `topMargin` for top slivers.
 */

import { type Scope, sliceScope } from './envelope-scope.ts';

const EPSILON = 1e-6;
const DEFAULT_MAX_SCOPES = 20_000;

/** Options for `splitDatumFloors`. */
export interface DatumFloorOptions {
	readonly datum: number;
	readonly floorStep: number;
	readonly label: string;
	readonly margin: string;
	readonly topMargin: string;
	/** Maximum total emitted scopes before failing fast with `RangeError` (default `20_000`). */
	readonly maxScopes?: number;
}

/** Cuts a wall scope into exact datum-aligned floors plus optional lower and upper margins. */
export function splitDatumFloors(scope: Scope, opts: DatumFloorOptions): readonly Scope[] {
	const { datum, floorStep, label, margin, topMargin } = opts;
	const maxScopes = opts.maxScopes ?? DEFAULT_MAX_SCOPES;
	if (!Number.isFinite(floorStep) || floorStep <= EPSILON) {
		throw new RangeError(
			`Datum repeat '${scope.label}.${label}' requires a positive meter floorHeight`
		);
	}
	const originY = scope.y0;
	const topY = scope.y1;
	const worldSpan = topY - originY;
	if (worldSpan <= EPSILON) return [];

	const firstFloor = Math.max(0, Math.ceil((originY - datum - EPSILON) / floorStep));
	const firstY = datum + firstFloor * floorStep;
	const plinthHeight = Math.min(worldSpan, Math.max(0, firstY - originY));
	const hasPlinth = plinthHeight > EPSILON;
	const count = firstY >= topY - EPSILON ? 0 : Math.floor((topY - firstY + EPSILON) / floorStep);
	const usedTop = firstY + count * floorStep;
	const hasTop = count > 0 || firstY < topY - EPSILON ? topY - usedTop > EPSILON : false;
	const total = (hasPlinth ? 1 : 0) + count + (hasTop ? 1 : 0);
	if (total > maxScopes) {
		throw new RangeError(`Envelope derivation exceeded ${maxScopes} scopes; check repeat sizes`);
	}

	const out: Scope[] = [];
	if (hasPlinth) {
		out.push(sliceBand(scope, 0, plinthHeight, originY, originY + plinthHeight, margin, 'low'));
	}
	if (firstY >= topY - EPSILON) return out;
	pushDatumFloors(out, scope, datum, floorStep, firstFloor, count, originY, label);
	if (hasTop) {
		out.push(sliceBand(scope, usedTop - originY, topY - usedTop, usedTop, topY, topMargin, 'high'));
	}
	return out;
}

function sliceBand(
	scope: Scope,
	offset: number,
	extent: number,
	y0: number,
	y1: number,
	label: string,
	slot: 'low' | 'high'
): Scope {
	return sliceScope(scope, { axis: 'y', offset, extent, y0, y1, label, slot });
}

function pushDatumFloors(
	out: Scope[],
	scope: Scope,
	datum: number,
	floorStep: number,
	firstFloor: number,
	count: number,
	originY: number,
	label: string
): void {
	for (let i = 0; i < count; i++) {
		const floor = firstFloor + i;
		const floorY = datum + floor * floorStep;
		const floorTopY = floorY + floorStep;
		const floorFromTop = count - 1 - i;
		out.push(
			sliceScope(scope, {
				axis: 'y',
				offset: floorY - originY,
				extent: floorStep,
				y0: floorY,
				y1: floorTopY,
				label,
				slot: floor,
				contextPatch: {
					floor,
					level: Math.round(floorY / floorStep),
					floorFromTop,
					isTierTop: floorFromTop === 0
				}
			})
		);
	}
}
