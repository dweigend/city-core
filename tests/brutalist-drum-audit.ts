/** Audits the stepped drums and the answer of Solar glass to a turned lot. */

import { expect } from 'bun:test';
import { type FacadeMesh, grammars, type Vec2, type VolumeInput } from '#lib';
import { checkVolume, cylinder, meshHash, slabCrossings, variant } from './brutalist-audit.ts';

const { brutalist } = grammars;

/** Expects a closed drum of the system's own shape, inside its circle and with glass between slabs. */
export function checkStepDrum(
	volume: VolumeInput,
	system: 'ziggurat' | 'metabolist' | 'solar'
): void {
	const preset = brutalist.presets[system];
	checkVolume(volume, preset, true);
	const [own, shared] = [system, 'monolith'].map((name) =>
		variant(name, { ...preset, system: name }, volume)
	);
	expect(meshHash(own)).not.toEqual(meshHash(shared));
	const sites = [{}, { lod: 1 }, { datum: 0.145, floorHeight: 3.333 }] as const;
	for (const site of [...sites, { ...sites[2], lod: 1 } as const])
		expect(slabCrossings(variant(system, {}, volume, site), site)).toBe(0);
	// The underside of an upper tier rests on the roof below it.
	if (volume !== cylinder) return;
	const reach = own.opaque.positions.map((x, i, all) => (i % 3 ? 0 : Math.hypot(x, all[i + 2])));
	expect(Math.max(...reach)).toBeLessThan(cylinder.radius + 1e-5);
	for (const lod of [0, 1, 2] as const)
		for (const drum of [cylinder, { ...cylinder, radius: 4, height: 10 }])
			expect(coveredSoffits(variant(system, {}, drum, { lod }))).toBe(0);
}

/** Counts downward triangles whose centroid lies in an upward triangle of the same level plane. */
function coveredSoffits({ opaque: { positions, normals, indices } }: FacadeMesh): number {
	const faces = Array.from({ length: indices.length / 3 }, (_, i) => {
		const ids = [...indices.subarray(i * 3, i * 3 + 3)];
		const [x, y, z] = [0, 1, 2].map((axis) => ids.map((id) => positions[id * 3 + axis]));
		return { x, y: y[0], z, up: normals[ids[0] * 3 + 1] };
	});
	const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value) / 3;
	const terraces = faces.filter(({ up }) => up > 0.999);
	return faces.filter((soffit) => {
		if (soffit.up > -0.999) return false;
		const [px, pz] = [mean(soffit.x), mean(soffit.z)];
		return terraces.some(({ x, y, z }) => {
			if (Math.abs(y - soffit.y) > 1e-4) return false;
			const sides = [1, 2, 0].map(
				(j, i) => (x[j] - x[i]) * (pz - z[i]) - (z[j] - z[i]) * (px - x[i])
			);
			return Math.max(...sides) < 0 || Math.min(...sides) > 0;
		});
	}).length;
}

/** Greatest change in meters of the world-space Solar glass on a lot turned by 90 degrees. */
export function solarDeviation(ring: readonly Vec2[], azimuth: number): number {
	const turned = ring.map(([x, z]): Vec2 => [-z, x]);
	const [original, lot] = [{ ring }, { ring: turned, azimuth }].map(
		({ ring, azimuth = 0 }) =>
			variant('solar', { base: 'battered', azimuth }, { ring, bottomY: 0, topY: 20.4 }).glass
				.positions
	);
	if (lot.length !== original.length) return Infinity;
	// As in rotateY(+90 degrees), (x, y, z) moves to (z, y, -x).
	const world = original.map((_, i) => [lot[i + 2], lot[i], -lot[i - 2]][i % 3]);
	return Math.max(...world.map((value, i) => Math.abs(value - original[i])));
}
