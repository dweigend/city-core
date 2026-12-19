/**
 * Spatial scope model, read-only `ScopeContext`, and right-handed local `(u, v, w)` trapezoid
 * scope helpers (A6, A9). Extraction and axis slicing live in `envelope-scope-slice.ts`.
 */

import type { Vec3 } from '../ports.ts';
import type { EdgeRole } from './envelope-volume.ts';
import type { PartOutput } from './grammar-rules.ts';
import {
	localToWorld,
	normalTiltDeg,
	sampleProfileFrame,
	type TrapezoidFrame,
	widestProfileFrame
} from './scope-frame.ts';
import { offsetTierProfile, type ProfileStation } from './volume-profile.ts';

export { volumeToScopes } from './envelope-scope-roots.ts';
export { sliceScope } from './envelope-scope-slice.ts';
export type { EdgeRole } from './envelope-volume.ts';

/** Primitive attribute value safe for JSON serialization (A3). */
export type EnvelopeValue = string | number | boolean;
/** Inheritable user-authored attribute map. */
export type EnvelopeAttributes = Readonly<Record<string, EnvelopeValue>>;
/** Cardinal compass orientation derived from the outward wall normal (-Z = north). */
export type Orientation = 'north' | 'east' | 'south' | 'west';

/** Built-in read-only spatial context derived by the CPU engine for every scope. */
export interface ScopeContext {
	readonly unitKey: string;
	readonly wallKey: string;
	readonly tier: number;
	readonly edgeIndex: number;
	readonly edgeRole: EdgeRole;
	readonly orientation: Orientation;
	/** Outward horizontal bearing in deg `[0, 360)` and surface slope tilt in deg `[-90, 90]`. */
	readonly azimuth: number;
	readonly tilt: number;
	/** True on cylinders/spheres where adjacent exterior corner angles `< 35°`. */
	readonly smoothEdge: boolean;
	/** Mid-height horizontal span (`u`) and vertical elevation span (`y1 - y0`) in meters. */
	readonly span: number;
	readonly height: number;
	readonly floorHeight: number;
	readonly plinth: number;
	readonly floor?: number;
	readonly level?: number;
	readonly floorFromTop?: number;
	readonly bay?: number;
	readonly bayFromEnd?: number;
	readonly layer?: string;
	/** Cumulative outward horizontal offset in meters from the base wall profile (`stack`). */
	readonly layerOffset: number;
	readonly isTerrace: boolean;
	readonly isTierTop: boolean;
}

/** Local right-handed planar trapezoid scope (`u` right, `v` up, `w` outward normal; A6, A9). */
export interface Scope {
	readonly key: string;
	readonly origin: Vec3;
	readonly u: Vec3;
	readonly v: Vec3;
	readonly w: Vec3;
	readonly size: Vec3;
	readonly topOffset: number;
	readonly topSpan: number;
	readonly y0: number;
	readonly y1: number;
	readonly uFrac: readonly [number, number];
	readonly label: string;
	readonly depth: number;
	readonly context: ScopeContext;
	readonly attrs: EnvelopeAttributes;
	readonly profile: readonly ProfileStation[];
	readonly part?: PartOutput;
}

/** Options for slicing one child scope from a parent scope. */
export interface SliceOptions {
	readonly axis: 'x' | 'y';
	readonly offset: number;
	readonly extent: number;
	readonly label: string;
	readonly slot: number | string;
	readonly y0?: number;
	readonly y1?: number;
	readonly contextPatch?: Partial<ScopeContext>;
}

/** Options for spawning one layered child scope in `stack`. */
export interface StackSliceOptions {
	readonly label: string;
	readonly layerKey: string;
	readonly offset: number;
	readonly attrs: EnvelopeAttributes;
}

const MIN_EDGE = 1e-6;

/** Maps local scope coordinates `(u, v, w)` in meters to a world XYZ point. */
export function scopePoint(scope: Scope, u: number, v: number, w = 0): Vec3 {
	return localToWorld(scope.origin, scope.u, scope.v, scope.w, u, v, w);
}

/** Creates a forwarded scope (`use` / `pick`) that preserves its spatial key and frame (A6). */
export function forwardScope(parent: Scope, label: string, attrs: EnvelopeAttributes): Scope {
	return Object.freeze({ ...parent, label, depth: parent.depth + 1, attrs });
}

/** Creates a layered child scope derived from the mitred horizontal `offsetTierProfile`. */
export function stackScope(parent: Scope, opts: StackSliceOptions): Scope {
	const { label, layerKey, offset, attrs } = opts;
	const key = `${parent.key}/${label}@${layerKey}`;
	const nextProfile = offsetTierProfile(parent.profile, offset);
	const baseCtx: ScopeContext = Object.freeze({
		...parent.context,
		layer: layerKey,
		layerOffset: parent.context.layerOffset + offset
	});
	if (Math.abs(offset) <= 1e-9) {
		return Object.freeze({
			...parent,
			key,
			label,
			depth: parent.depth + 1,
			context: baseCtx,
			attrs
		});
	}
	const frame = resolveStackFrame(parent, nextProfile);
	if (!frame) {
		return Object.freeze({
			...parent,
			key,
			label,
			depth: parent.depth + 1,
			context: baseCtx,
			attrs,
			profile: nextProfile
		});
	}
	return buildOffsetStackScope(parent, key, label, frame, baseCtx, attrs, nextProfile);
}

function buildOffsetStackScope(
	parent: Scope,
	key: string,
	label: string,
	frame: TrapezoidFrame,
	baseCtx: ScopeContext,
	attrs: EnvelopeAttributes,
	profile: readonly ProfileStation[]
): Scope {
	const context: ScopeContext = Object.freeze({
		...baseCtx,
		tilt: normalTiltDeg(frame.w[1]),
		span: (frame.bottomSpan + frame.topSpan) / 2
	});
	return frameToScope({
		key,
		label,
		depth: parent.depth + 1,
		frame,
		sizeZ: parent.size[2],
		y0: parent.y0,
		y1: parent.y1,
		uFrac: parent.uFrac,
		context,
		attrs,
		profile
	});
}

/** Attaches a terminal semantic `PartOutput` to a leaf scope without moving it. */
export function attachPart(scope: Scope, part: PartOutput, attrs: EnvelopeAttributes): Scope {
	return Object.freeze({ ...scope, depth: scope.depth + 1, attrs, part: Object.freeze(part) });
}

/** Packs a `TrapezoidFrame` and metadata into a frozen `Scope`. */
export function frameToScope(args: {
	readonly key: string;
	readonly label: string;
	readonly depth: number;
	readonly frame: TrapezoidFrame;
	readonly sizeZ: number;
	readonly y0: number;
	readonly y1: number;
	readonly uFrac: readonly [number, number];
	readonly context: ScopeContext;
	readonly attrs: EnvelopeAttributes;
	readonly profile: readonly ProfileStation[];
}): Scope {
	const { frame } = args;
	return Object.freeze({
		key: args.key,
		origin: frame.origin,
		u: frame.u,
		v: frame.v,
		w: frame.w,
		size: Object.freeze([frame.bottomSpan, frame.height, args.sizeZ] as const),
		topOffset: frame.topOffset,
		topSpan: frame.topSpan,
		y0: args.y0,
		y1: args.y1,
		uFrac: args.uFrac,
		label: args.label,
		depth: args.depth,
		context: args.context,
		attrs: args.attrs,
		profile: args.profile
	});
}

function resolveStackFrame(
	parent: Scope,
	nextProfile: readonly ProfileStation[]
): TrapezoidFrame | null {
	const fullCurved =
		nextProfile.length > 2 &&
		parent.y0 <= nextProfile[0].y + MIN_EDGE &&
		parent.y1 >= nextProfile[nextProfile.length - 1].y - MIN_EDGE;
	return fullCurved
		? widestProfileFrame(nextProfile, parent.context.edgeIndex, parent.y0, parent.y1, parent.uFrac)
		: sampleProfileFrame(nextProfile, parent.context.edgeIndex, parent.y0, parent.y1, parent.uFrac);
}
