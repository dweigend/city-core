/**
 * Mass-volume `BufferGeometry` builder for `EnvelopeOverlay`: lofts all tiers of an
 * `EnvelopeVolume` using the floor-sampled non-inverting inset core profile and pole caps.
 */

import {
	Box3,
	BufferAttribute,
	BufferGeometry,
	type Material,
	Mesh,
	ShapeUtils,
	Vector2,
	Vector3
} from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import type { EnvelopeVolume, TierVolume } from '../sim/envelope/envelope-volume.ts';
import { ringCentroid, ringSignedArea2 } from '../sim/envelope/ring-mitre.ts';
import {
	insetTierProfile,
	type ProfileStation,
	tierProfile
} from '../sim/envelope/volume-profile.ts';
import type { Vec2 } from '../sim/ports.ts';

/** Mass mesh: full smooth volume for depth cuts, or floor-sampled inset core for leaves. */
export function buildMassMesh(
	node: Envelope,
	inset: number,
	material: Material,
	spectrum: boolean
): Mesh {
	const { volume, datum, floorHeight } = node;
	const insetCaps =
		spectrum &&
		(node.roots.some((root) => root.label === 'Roof') || volume.tiers.some((tier) => tier.openTop));
	const mesh = new Mesh(
		buildVolumeGeometry(volume, inset, datum, floorHeight, insetCaps),
		material
	);
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	return mesh;
}

/** World bounds of all tier stations, including sphere equators between the poles. */
export function volumeBounds(volume: EnvelopeVolume): Box3 {
	const bounds = new Box3();
	const point = new Vector3();
	for (const tier of volume.tiers) {
		for (const { ring, y } of tierProfile(tier)) {
			ring.forEach(([x, z]) => {
				bounds.expandByPoint(point.set(x, y, z));
			});
		}
	}
	return bounds;
}

/** Extrudes/lofts all tiers of an `EnvelopeVolume` (floor-sampled inset core when `inset > 0`). */
export function buildVolumeGeometry(
	volume: EnvelopeVolume,
	inset = 0,
	datum = 0,
	floorHeight = 0,
	insetCaps = false
): BufferGeometry {
	const positions: number[] = [];
	for (const tier of volume.tiers)
		appendTierTriangles(positions, tier, inset, datum, floorHeight, insetCaps);
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3));
	geometry.computeVertexNormals();
	return geometry;
}

function appendTierTriangles(
	positions: number[],
	tier: TierVolume,
	inset: number,
	datum: number,
	floorHeight: number,
	insetCaps: boolean
): void {
	const stations = insetCaps
		? insetCore(tier, inset)
		: insetTierProfile(tier, inset, datum, floorHeight);
	for (let s = 0; s < stations.length - 1; s++) {
		appendStationBand(positions, stations[s], stations[s + 1]);
	}
	const profile = insetCaps || tier.openTop ? stations : tierProfile(tier);
	const top = profile[profile.length - 1];
	appendHorizontalCap(positions, top.ring, top.y, true);
	appendHorizontalCap(positions, stations[0].ring, stations[0].y, false);
}

// Preserve the authored latitude bands and shrink both poles around the tier midpoint.
function insetCore(tier: TierVolume, inset: number): readonly ProfileStation[] {
	const mid = (tier.bottomY + tier.topY) / 2;
	const scale = Math.max(0.001, 1 - inset / (tier.topY - mid));
	if (!tier.profile) {
		return insetTierProfile(tier, inset).map(({ ring, y }) => ({
			ring,
			y: mid + (y - mid) * scale
		}));
	}
	const [cx, cz] = ringCentroid(tier.ring);
	return tier.profile.map(({ y, ring }) => ({
		y: mid + (y - mid) * scale,
		ring: ring.map(([x, z]): Vec2 => [cx + (x - cx) * scale, cz + (z - cz) * scale])
	}));
}

function appendStationBand(positions: number[], low: ProfileStation, high: ProfileStation): void {
	const count = low.ring.length;
	for (let i = 0; i < count; i++) {
		const next = (i + 1) % count;
		const a0 = low.ring[i];
		const b0 = low.ring[next];
		const a1 = high.ring[i];
		const b1 = high.ring[next];
		positions.push(a0[0], low.y, a0[1], b0[0], low.y, b0[1], b1[0], high.y, b1[1]);
		positions.push(a0[0], low.y, a0[1], b1[0], high.y, b1[1], a1[0], high.y, a1[1]);
	}
}

function appendHorizontalCap(
	positions: number[],
	ring: readonly Vec2[],
	y: number,
	up: boolean
): void {
	const area2 = Math.abs(ringSignedArea2(ring));
	if (area2 <= 1e-10) return;
	if (area2 <= 1e-3) {
		appendCapFan(positions, ring, y, up);
		return;
	}
	appendCapTriangles(positions, ring, y, up);
}

function appendCapFan(positions: number[], ring: readonly Vec2[], y: number, up: boolean): void {
	const [cx, cz] = ringCentroid(ring);
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i];
		const b = ring[(i + 1) % ring.length];
		if (up) positions.push(cx, y, cz, a[0], y, a[1], b[0], y, b[1]);
		else positions.push(cx, y, cz, b[0], y, b[1], a[0], y, a[1]);
	}
}

function appendCapTriangles(
	positions: number[],
	ring: readonly Vec2[],
	y: number,
	up: boolean
): void {
	const contour = ring.map((pt) => new Vector2(pt[0], pt[1]));
	for (const [i0, i1, i2] of ShapeUtils.triangulateShape(contour, [])) {
		const p0 = ring[i0];
		const p1 = ring[i1];
		const p2 = ring[i2];
		const ny = (p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]);
		const forward = up ? ny >= 0 : ny <= 0;
		if (forward) positions.push(p0[0], y, p0[1], p1[0], y, p1[1], p2[0], y, p2[1]);
		else positions.push(p0[0], y, p0[1], p2[0], y, p2[1], p1[0], y, p1[1]);
	}
}
