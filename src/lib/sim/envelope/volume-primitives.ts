/**
 * Pure headless primitive volume builders (`prism`, `cylinder`, `pyramid`, `sphere`) for
 * `EnvelopeVolume` (A3, B2, B7). Regular polygons orient edge 0 symmetrically toward South (+Z).
 */

import type { Vec2 } from '../ports.ts';
import type { EdgeRole, TierVolume } from './envelope-volume.ts';
import type { ProfileStation } from './volume-profile.ts';

/** Regular N-sided vertical prism (for example a pentagon with `sides: 5`). */
export interface PrismInput {
	readonly shape: 'prism';
	/** Stable volume key, defaulting to `unit`. */
	readonly key?: string;
	/** Polygon side count in `[3, 64]`. */
	readonly sides: number;
	/** Circumradius in meters (`> 0`). */
	readonly radius: number;
	/** Extrusion height in meters (`> 0`). */
	readonly height: number;
	/** Base world-Y elevation in meters (default `0`). */
	readonly bottomY?: number;
	/** One role per side, starting with the edge facing +Z. */
	readonly edgeRoles?: readonly EdgeRole[];
}

/** Faceted vertical cylinder approximated by a regular `segments`-gon ring. */
export interface CylinderInput {
	readonly shape: 'cylinder';
	/** Stable volume key, defaulting to `unit`. */
	readonly key?: string;
	/** Cylinder radius in meters (`> 0`). */
	readonly radius: number;
	/** Extrusion height in meters (`> 0`). */
	readonly height: number;
	/** Meridian segment count in `[6, 64]` (default `16`). */
	readonly segments?: number;
	/** Base elevation in world meters, defaulting to zero. */
	readonly bottomY?: number;
}

/** Tapered pyramid (rectangular base by default, or regular `sides`-gon if specified). */
export interface PyramidInput {
	readonly shape: 'pyramid';
	/** Stable volume key, defaulting to `unit`. */
	readonly key?: string;
	/** Positive X extent in meters, or the base diameter for a regular polygon. */
	readonly width: number;
	/** Positive Z extent in meters. Only rectangular bases use this dimension. */
	readonly depth: number;
	/** Positive height in meters above the base. */
	readonly height: number;
	/** Regular base side count in [3, 64]. Omit for a rectangular base. */
	readonly sides?: number;
	/** Apex-to-base scale ratio in `(0, 1)` (default `0.002`). */
	readonly topScale?: number;
	/** Base elevation in world meters, defaulting to zero. */
	readonly bottomY?: number;
}

/** Faceted sphere lofted across `rings` latitude stations and `segments` meridians. */
export interface SphereInput {
	readonly shape: 'sphere';
	/** Stable volume key, defaulting to `unit`. */
	readonly key?: string;
	/** Positive sphere radius in meters. */
	readonly radius: number;
	/** Meridian segment count in `[6, 64]` (default `16`). */
	readonly segments?: number;
	/** Latitude ring count in `[4, 48]` (default `16`). */
	readonly rings?: number;
	/** Base elevation in world meters, defaulting to zero. */
	readonly bottomY?: number;
}

/** Built-in JSON-serializable primitive volume inputs (A3). */
export type PrimitiveVolumeInput = PrismInput | CylinderInput | PyramidInput | SphereInput;

const VALID_EDGE_ROLES = new Set<string>(['street', 'court', 'side', 'party', 'unknown']);
const PRIMITIVE_KEYS: Readonly<Record<PrimitiveVolumeInput['shape'], ReadonlySet<string>>> = {
	prism: new Set(['shape', 'key', 'sides', 'radius', 'height', 'bottomY', 'edgeRoles']),
	cylinder: new Set(['shape', 'key', 'radius', 'height', 'segments', 'bottomY']),
	pyramid: new Set(['shape', 'key', 'width', 'depth', 'height', 'sides', 'topScale', 'bottomY']),
	sphere: new Set(['shape', 'key', 'radius', 'segments', 'rings', 'bottomY'])
};
const DEFAULT_SEGMENTS = 16;
const DEFAULT_SPHERE_RINGS = 16;
const DEFAULT_PYRAMID_TOP = 0.002;
/** Closed 2 mm pole radius keeps CCW edge directions valid while remaining watertight. */
const POLE_RADIUS = 0.002;

/** Builds a normalized CCW regular `sides`-gon ring with edge 0 centered facing South (+Z). */
function regularRing(sides: number, radius: number): readonly Vec2[] {
	const step = (Math.PI * 2) / sides;
	const start = Math.PI / 2 + Math.PI / sides;
	const pts: Vec2[] = [];
	for (let i = 0; i < sides; i++) {
		const angle = start - i * step;
		pts.push(Object.freeze([Math.cos(angle) * radius, Math.sin(angle) * radius] as const));
	}
	return Object.freeze(pts);
}

/** Rejects unknown keys on a volume input object with `RangeError`. */
export function assertAllowedKeys(
	input: object,
	allowed: ReadonlySet<string>,
	label: string
): void {
	for (const key of Object.keys(input)) {
		if (!allowed.has(key)) throw new RangeError(`Unknown Envelope ${label} property '${key}'`);
	}
}

/** Resolves any `PrimitiveVolumeInput` into a normalized `TierVolume`. */
export function buildPrimitiveTier(key: string, input: PrimitiveVolumeInput): TierVolume {
	assertPrimitiveInput(input);
	const bottomY = validateFinite('bottomY', input.bottomY ?? 0);
	if (input.shape === 'prism') return buildPrismTier(key, input, bottomY);
	if (input.shape === 'cylinder') return buildCylinderTier(key, input, bottomY);
	if (input.shape === 'pyramid') return buildPyramidTier(key, input, bottomY);
	return buildSphereTier(key, input, bottomY);
}

/** Validates an optional per-edge `edgeRoles` array matching a ring of `count` edges. */
export function validateEdgeRoles(
	key: string,
	roles: readonly EdgeRole[] | undefined,
	count: number
): readonly EdgeRole[] | undefined {
	if (roles === undefined) return undefined;
	if (!Array.isArray(roles) || roles.length !== count) {
		throw new RangeError(`Envelope volume '${key}' edgeRoles must have length ${count}`);
	}
	for (let i = 0; i < roles.length; i++) {
		if (!VALID_EDGE_ROLES.has(roles[i])) {
			throw new RangeError(`Envelope volume '${key}' edgeRoles[${i}] is invalid: '${roles[i]}'`);
		}
	}
	return Object.freeze([...roles]);
}

/** Validates a positive finite metric dimension in meters. */
export function validatePositiveMetric(name: string, value: number): number {
	if (!Number.isFinite(value) || value <= 0) {
		throw new RangeError(`Envelope volume ${name} must be finite and positive, got ${value}`);
	}
	return value;
}

/** Builds a centered CCW rectangular ring of `width` (X) by `depth` (Z) in meters. */
export function rectRing(width: number, depth: number): readonly Vec2[] {
	const halfW = width / 2;
	const halfD = depth / 2;
	return Object.freeze([
		Object.freeze([-halfW, halfD] as const),
		Object.freeze([halfW, halfD] as const),
		Object.freeze([halfW, -halfD] as const),
		Object.freeze([-halfW, -halfD] as const)
	]);
}

/** Validates that a numeric volume dimension is finite. */
export function validateFinite(name: string, value: number): number {
	if (!Number.isFinite(value)) {
		throw new RangeError(`Envelope volume ${name} must be finite, got ${value}`);
	}
	return value;
}

/** Deep-freezes a `PrimitiveVolumeInput` for inputs-only `toJSON()` storage (A3). */
export function clonePrimitiveInput(input: PrimitiveVolumeInput): PrimitiveVolumeInput {
	assertPrimitiveInput(input);
	if (input.shape === 'prism' && input.edgeRoles !== undefined) {
		if (!Array.isArray(input.edgeRoles))
			throw new RangeError('Envelope volume edgeRoles must be an array');
		return Object.freeze({ ...input, edgeRoles: Object.freeze([...input.edgeRoles]) });
	}
	return Object.freeze({ ...input });
}

function assertPrimitiveInput(input: PrimitiveVolumeInput): void {
	const shape: unknown = input.shape;
	if (shape !== 'prism' && shape !== 'cylinder' && shape !== 'pyramid' && shape !== 'sphere') {
		throw new RangeError(`Unknown Envelope volume shape '${String(shape)}'`);
	}
	assertAllowedKeys(input, PRIMITIVE_KEYS[shape], `${shape} volume`);
}

function makeTier(
	key: string,
	ring: readonly Vec2[],
	bottomY: number,
	topY: number,
	extra?: Pick<TierVolume, 'edgeRoles' | 'profile' | 'openTop'>
): TierVolume {
	return Object.freeze({ key, tierIndex: 0, ring, bottomY, topY, isTerrace: false, ...extra });
}

function buildPrismTier(key: string, input: PrismInput, bottomY: number): TierVolume {
	const sides = validateInt('sides', input.sides, 3, 64);
	const radius = validatePositiveMetric('radius', input.radius);
	const height = validatePositiveMetric('height', input.height);
	const roles = validateEdgeRoles(key, input.edgeRoles, sides);
	const extra = roles ? { edgeRoles: roles } : undefined;
	return makeTier(key, regularRing(sides, radius), bottomY, bottomY + height, extra);
}

function buildCylinderTier(key: string, input: CylinderInput, bottomY: number): TierVolume {
	const segments = validateInt('segments', input.segments ?? DEFAULT_SEGMENTS, 6, 64);
	const radius = validatePositiveMetric('radius', input.radius);
	const height = validatePositiveMetric('height', input.height);
	return makeTier(key, regularRing(segments, radius), bottomY, bottomY + height);
}

function buildPyramidTier(key: string, input: PyramidInput, bottomY: number): TierVolume {
	const width = validatePositiveMetric('width', input.width);
	const depth = validatePositiveMetric('depth', input.depth);
	const height = validatePositiveMetric('height', input.height);
	const topScale = input.topScale ?? DEFAULT_PYRAMID_TOP;
	if (!Number.isFinite(topScale) || topScale <= 0 || topScale >= 1) {
		throw new RangeError(`Pyramid topScale must be in (0, 1), got ${topScale}`);
	}
	const baseRing =
		input.sides !== undefined
			? regularRing(validateInt('sides', input.sides, 3, 64), width / 2)
			: rectRing(width, depth);
	const profile: readonly ProfileStation[] = Object.freeze([
		Object.freeze({ y: bottomY, ring: baseRing }),
		Object.freeze({ y: bottomY + height, ring: scaleRing(baseRing, topScale) })
	]);
	return makeTier(key, baseRing, bottomY, bottomY + height, { profile, openTop: topScale <= 0.05 });
}

function buildSphereTier(key: string, input: SphereInput, bottomY: number): TierVolume {
	const radius = validatePositiveMetric('radius', input.radius);
	const segments = validateInt('segments', input.segments ?? DEFAULT_SEGMENTS, 6, 64);
	const rings = validateInt('rings', input.rings ?? DEFAULT_SPHERE_RINGS, 4, 48);
	const unit = regularRing(segments, 1);
	const stations: ProfileStation[] = [];
	for (let i = 0; i <= rings; i++) {
		const theta = (Math.PI * i) / rings;
		const y = bottomY + radius * (1 - Math.cos(theta));
		const ring = scaleRing(unit, Math.max(POLE_RADIUS, radius * Math.sin(theta)));
		stations.push(Object.freeze({ y, ring }));
	}
	const extra = { profile: Object.freeze(stations), openTop: true };
	return makeTier(key, stations[0].ring, bottomY, bottomY + radius * 2, extra);
}

function scaleRing(ring: readonly Vec2[], scale: number): readonly Vec2[] {
	return Object.freeze(ring.map(([x, z]): Vec2 => Object.freeze([x * scale, z * scale] as const)));
}

function validateInt(name: string, value: number, min: number, max: number): number {
	if (!Number.isInteger(value) || value < min || value > max) {
		throw new RangeError(
			`Envelope volume ${name} must be an integer in [${min}, ${max}], got ${value}`
		);
	}
	return value;
}
