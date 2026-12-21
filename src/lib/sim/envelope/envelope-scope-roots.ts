/** Extracts root walls and optional trapezoidal roof scopes for each Envelope tier. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { Vec2 } from '../ports.ts';
import {
	type EnvelopeAttributes,
	frameToScope,
	type Orientation,
	type Scope,
	type ScopeContext
} from './envelope-scope.ts';
import type { EdgeRole, EnvelopeVolume, TierVolume } from './envelope-volume.ts';
import { edgeCornerAngleDeg } from './ring-mitre.ts';
import {
	azimuthToOrientation,
	buildTrapezoidFrame,
	normalAzimuthDeg,
	normalTiltDeg,
	type TrapezoidFrame
} from './scope-frame.ts';
import { type ProfileStation, tierProfile, widestProfileRing } from './volume-profile.ts';

const PARALLEL_TOLERANCE = 1e-5;
const MIN_EDGE = 1e-6;
const SMOOTH_ANGLE_DEG = 35;
const FULL_FRAC: readonly [number, number] = Object.freeze([0, 1]);
const EMPTY_ATTRS: EnvelopeAttributes = Object.freeze({});

/** Extracts outward-facing Wall scopes and optional Roof scopes from closed trapezoidal caps. */
export function volumeToScopes(
	volume: EnvelopeVolume,
	floorHeight: number,
	datum: number,
	roofs = false
): readonly Scope[] {
	if (typeof roofs !== 'boolean') throw new RangeError('Envelope roofs must be a boolean');
	const scopes: Scope[] = [];
	for (const tier of volume.tiers) {
		const profile = tierProfile(tier);
		appendTierWalls(scopes, volume.key, tier, floorHeight, datum, profile);
		if (roofs) appendTierRoof(scopes, volume.key, tier, floorHeight, profile);
	}
	return Object.freeze(scopes);
}

function appendTierWalls(
	scopes: Scope[],
	unitKey: string,
	tier: TierVolume,
	floorHeight: number,
	datum: number,
	profile: readonly ProfileStation[]
): void {
	const worldH = tier.topY - tier.bottomY;
	if (worldH <= MIN_EDGE) return;
	const widest = widestProfileRing(profile);
	const botRing = profile.length > 2 ? widest : profile[0].ring;
	const topRing = profile.length > 2 ? widest : profile[profile.length - 1].ring;
	const plinth = tier.tierIndex === 0 ? Math.max(0, Math.min(worldH, datum - tier.bottomY)) : 0;
	for (let i = 0; i < widest.length; i++) {
		const next = (i + 1) % widest.length;
		const frame = buildTrapezoidFrame(
			botRing[i],
			botRing[next],
			tier.bottomY,
			topRing[i],
			topRing[next],
			tier.topY
		);
		if (!frame) continue;
		scopes.push(
			buildRootScope(unitKey, tier, i, frame, widest, worldH, floorHeight, plinth, profile)
		);
	}
}

function buildRootScope(
	unitKey: string,
	tier: TierVolume,
	edgeIndex: number,
	frame: TrapezoidFrame,
	widest: ProfileStation['ring'],
	worldH: number,
	floorHeight: number,
	plinth: number,
	profile: readonly ProfileStation[]
): Scope {
	const azimuth = normalAzimuthDeg(frame.w[0], frame.w[2]);
	const orientation = azimuthToOrientation(azimuth);
	const wallKey = `${tier.key}/e${edgeIndex}`;
	const context: ScopeContext = Object.freeze({
		unitKey,
		wallKey,
		tier: tier.tierIndex,
		edgeIndex,
		edgeRole: resolveEdgeRole(tier.edgeRoles, edgeIndex, orientation),
		orientation,
		azimuth,
		tilt: normalTiltDeg(frame.w[1]),
		smoothEdge: edgeCornerAngleDeg(widest, edgeIndex) < SMOOTH_ANGLE_DEG,
		span: (frame.bottomSpan + frame.topSpan) / 2,
		height: worldH,
		floorHeight,
		plinth,
		layerOffset: 0,
		isTerrace: tier.isTerrace,
		isTierTop: false
	});
	return rootScope(context, frame, profile, tier.bottomY, tier.topY);
}

function rootScope(
	context: ScopeContext,
	frame: TrapezoidFrame,
	profile: readonly ProfileStation[],
	y0: number,
	y1: number
): Scope {
	return frameToScope({
		key: context.wallKey,
		label: context.isTierTop ? 'Roof' : 'Wall',
		depth: 0,
		frame,
		sizeZ: 0,
		y0,
		y1,
		uFrac: FULL_FRAC,
		context,
		attrs: EMPTY_ATTRS,
		profile
	});
}

function appendTierRoof(
	scopes: Scope[],
	unitKey: string,
	tier: TierVolume,
	floorHeight: number,
	profile: readonly ProfileStation[]
): void {
	const topRing = profile[profile.length - 1].ring;
	if (tier.openTop || topRing.length !== 4) return;
	const y = tier.topY;
	const frame = roofFrame(topRing, y);
	if (!frame || frame.w[1] <= 0.5) return;
	const context = roofContext(unitKey, tier, frame, floorHeight);
	scopes.push(rootScope(context, frame, profile, y, y));
}

function roofFrame([a, b, c, d]: readonly Vec2[], y: number): TrapezoidFrame | null {
	if (parallel(a, b, d, c)) return buildTrapezoidFrame(a, b, y, d, c, y);
	if (parallel(b, c, a, d)) return buildTrapezoidFrame(b, c, y, a, d, y);
	return null;
}

function parallel(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
	const first = new Vector2(b[0] - a[0], b[1] - a[1]);
	const second = new Vector2(d[0] - c[0], d[1] - c[1]);
	return Math.abs(first.cross(second)) <= PARALLEL_TOLERANCE * first.length() * second.length();
}

function roofContext(
	unitKey: string,
	tier: TierVolume,
	frame: TrapezoidFrame,
	floorHeight: number
): ScopeContext {
	return Object.freeze({
		unitKey,
		wallKey: `${tier.key}/roof`,
		tier: tier.tierIndex,
		edgeIndex: 0,
		edgeRole: 'side',
		orientation: azimuthToOrientation(0),
		azimuth: 0,
		tilt: 90,
		smoothEdge: false,
		span: (frame.bottomSpan + frame.topSpan) / 2,
		height: frame.height,
		floorHeight,
		plinth: 0,
		layerOffset: 0,
		isTerrace: tier.isTerrace,
		isTierTop: true
	});
}

/** Resolves an authored edge role or the default role for its orientation. */
export function resolveEdgeRole(
	roles: readonly EdgeRole[] | undefined,
	index: number,
	orientation: Orientation
): EdgeRole {
	if (roles) return roles[index];
	return orientation === 'south' ? 'street' : 'side';
}
