/**
 * Axis slicing (`sliceScope`) along `'x'` and `'y'` over planar trapezoids and curved
 * `ProfileStation[]` lofts (A6, A9).
 */

import {
	frameToScope,
	type Scope,
	type ScopeContext,
	type SliceOptions,
	scopePoint
} from './envelope-scope.ts';
import {
	normalTiltDeg,
	sampleProfileFrame,
	sliceTrapezoidX,
	sliceTrapezoidY,
	type TrapezoidFrame
} from './scope-frame.ts';

const MIN_EDGE = 1e-6;

/** Creates one child scope sliced along local `'x'` (`u`) or `'y'` (`v`) from a parent scope. */
export function sliceScope(parent: Scope, opts: SliceOptions): Scope {
	const key = `${parent.key}/${opts.label}#${opts.slot}`;
	return opts.axis === 'x' ? sliceScopeX(parent, key, opts) : sliceScopeY(parent, key, opts);
}

/** Slices every nonempty profile station band and indexes the resulting scope cut. */
export function sliceStationBands(
	parent: Scope,
	label: string,
	maxScopes: number,
	indexContext: (index: number, count: number) => Partial<ScopeContext> | undefined
): readonly Scope[] {
	const bands = scopeStationBands(parent);
	if (bands.length > maxScopes) {
		throw new RangeError(`Envelope derivation exceeded ${maxScopes} scopes; check repeat sizes`);
	}
	return bands.map(([y0, y1], i) =>
		sliceScope(parent, {
			axis: 'y',
			offset: y0 - parent.y0,
			extent: y1 - y0,
			y0,
			y1,
			label,
			slot: i,
			contextPatch: indexContext(i, bands.length)
		})
	);
}

function scopeStationBands(parent: Scope): readonly (readonly [number, number])[] {
	const bands: [number, number][] = [];
	for (let i = 1; i < parent.profile.length; i++) {
		const y0 = Math.max(parent.y0, parent.profile[i - 1].y);
		const y1 = Math.min(parent.y1, parent.profile[i].y);
		if (y1 > y0) bands.push([y0, y1]);
	}
	return bands;
}

function sliceScopeX(parent: Scope, key: string, opts: SliceOptions): Scope {
	const slice = sliceTrapezoidX(
		parent.size[0],
		parent.topOffset,
		parent.topSpan,
		parent.context.span,
		parent.uFrac,
		opts.offset,
		opts.extent
	);
	const worldH = parent.y1 - parent.y0;
	const context: ScopeContext = Object.freeze({
		...parent.context,
		...opts.contextPatch,
		span: (slice.bottomSpan + slice.topSpan) / 2,
		height: worldH <= MIN_EDGE ? parent.context.height : worldH
	});
	return Object.freeze({
		...parent,
		key,
		origin: Object.freeze(scopePoint(parent, slice.uB0, 0, 0)),
		size: Object.freeze([slice.bottomSpan, parent.size[1], parent.size[2]] as const),
		topOffset: slice.topOffset,
		topSpan: slice.topSpan,
		uFrac: slice.uFrac,
		label: opts.label,
		depth: parent.depth + 1,
		context
	});
}

function sliceScopeY(parent: Scope, key: string, opts: SliceOptions): Scope {
	const worldH = parent.y1 - parent.y0;
	const horizontal = worldH <= MIN_EDGE && parent.size[1] > MIN_EDGE;
	const span = horizontal ? parent.size[1] : worldH;
	const t0 = span > MIN_EDGE ? opts.offset / span : 0;
	const t1 = span > MIN_EDGE ? (opts.offset + opts.extent) / span : 1;
	if (horizontal) {
		return buildFlatSliceY(parent, key, opts, t0, t1, parent.y0, parent.y1, opts.extent);
	}
	const y0 = opts.y0 ?? parent.y0 + worldH * t0;
	const y1 = opts.y1 ?? parent.y0 + worldH * t1;
	const childH = Math.max(0, y1 - y0);
	const fullWidth = parent.uFrac[0] <= MIN_EDGE && parent.uFrac[1] >= 1 - MIN_EDGE;
	const curved =
		fullWidth && parent.profile.length > 2
			? sampleProfileFrame(parent.profile, parent.context.edgeIndex, y0, y1, parent.uFrac)
			: null;
	if (curved) return buildCurvedSliceY(parent, key, opts, curved, y0, y1, childH);
	return buildFlatSliceY(parent, key, opts, t0, t1, y0, y1, childH);
}

function buildCurvedSliceY(
	parent: Scope,
	key: string,
	opts: SliceOptions,
	frame: TrapezoidFrame,
	y0: number,
	y1: number,
	childH: number
): Scope {
	const context: ScopeContext = Object.freeze({
		...parent.context,
		...opts.contextPatch,
		tilt: normalTiltDeg(frame.w[1]),
		span: (frame.bottomSpan + frame.topSpan) / 2,
		height: childH
	});
	return frameToScope({
		key,
		label: opts.label,
		depth: parent.depth + 1,
		frame,
		sizeZ: parent.size[2],
		y0,
		y1,
		uFrac: parent.uFrac,
		context,
		attrs: parent.attrs,
		profile: parent.profile
	});
}

function buildFlatSliceY(
	parent: Scope,
	key: string,
	opts: SliceOptions,
	t0: number,
	t1: number,
	y0: number,
	y1: number,
	childH: number
): Scope {
	const slice = sliceTrapezoidY(
		parent.size[0],
		parent.size[1],
		parent.topOffset,
		parent.topSpan,
		t0,
		t1
	);
	const context: ScopeContext = Object.freeze({
		...parent.context,
		...opts.contextPatch,
		span: (slice.bottomSpan + slice.topSpan) / 2,
		height: childH
	});
	return Object.freeze({
		...parent,
		key,
		origin: Object.freeze(scopePoint(parent, slice.uL0, slice.slopeOff, 0)),
		size: Object.freeze([slice.bottomSpan, slice.slopeExt, parent.size[2]] as const),
		topOffset: slice.topOffset,
		topSpan: slice.topSpan,
		y0,
		y1,
		label: opts.label,
		depth: parent.depth + 1,
		context
	});
}
