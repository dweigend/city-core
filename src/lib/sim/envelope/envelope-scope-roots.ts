/**
 * Root Wall and optional Roof scope extraction (`volumeToScopes`) for every tier of an `EnvelopeVolume` (A6, A9).
 */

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

const MIN_EDGE = 1e-6;
const SMOOTH_ANGLE_DEG = 35;
const FULL_FRAC: readonly [number, number] = Object.freeze([0, 1]);
const EMPTY_ATTRS: EnvelopeAttributes = Object.freeze({});

/** Extracts outward-facing Wall scopes and optional Roof scopes from closed quad caps. */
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
	const edgeRole = resolveEdgeRole(tier.edgeRoles, edgeIndex, orientation);
	const wallKey = `${tier.key}/e${edgeIndex}`;
	const context: ScopeContext = Object.freeze({
		unitKey,
		wallKey,
		tier: tier.tierIndex,
		edgeIndex,
		edgeRole,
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
	return frameToScope({
		key: wallKey,
		label: 'Wall',
		depth: 0,
		frame,
		sizeZ: 0,
		y0: tier.bottomY,
		y1: tier.topY,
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
	const [a, b, c, d] = topRing;
	const y = tier.topY;
	const frame = buildTrapezoidFrame(a, b, y, d, c, y);
	if (!frame || frame.w[1] <= 0.5) return;
	const key = `${tier.key}/roof`;
	scopes.push(
		frameToScope({
			key,
			label: 'Roof',
			depth: 0,
			frame,
			sizeZ: 0,
			y0: y,
			y1: y,
			uFrac: FULL_FRAC,
			context: roofContext(unitKey, key, tier, frame, floorHeight),
			attrs: EMPTY_ATTRS,
			profile
		})
	);
}

function roofContext(
	unitKey: string,
	key: string,
	tier: TierVolume,
	frame: TrapezoidFrame,
	floorHeight: number
): ScopeContext {
	return Object.freeze({
		unitKey,
		wallKey: key,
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

function resolveEdgeRole(
	roles: readonly EdgeRole[] | undefined,
	index: number,
	orientation: Orientation
): EdgeRole {
	if (roles) return roles[index];
	return orientation === 'south' ? 'street' : 'side';
}
