/**
 * Root `Wall` scope extraction (`volumeToScopes`) for every tier of an `EnvelopeVolume` (A6, A9).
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

/** Extracts outward-facing `Wall` root scopes from every tier of an `EnvelopeVolume`. */
export function volumeToScopes(
	volume: EnvelopeVolume,
	floorHeight: number,
	datum: number
): readonly Scope[] {
	const scopes: Scope[] = [];
	for (const tier of volume.tiers) {
		appendTierScopes(scopes, volume.key, tier, floorHeight, datum);
	}
	return Object.freeze(scopes);
}

function appendTierScopes(
	scopes: Scope[],
	unitKey: string,
	tier: TierVolume,
	floorHeight: number,
	datum: number
): void {
	const worldH = tier.topY - tier.bottomY;
	if (worldH <= MIN_EDGE) return;
	const profile = tierProfile(tier);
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

function resolveEdgeRole(
	roles: readonly EdgeRole[] | undefined,
	index: number,
	orientation: Orientation
): EdgeRole {
	if (roles) return roles[index];
	return orientation === 'south' ? 'street' : 'side';
}
