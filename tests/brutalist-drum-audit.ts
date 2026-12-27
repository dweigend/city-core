/** Audits the stepped drums and the answer of Solar glass to a turned lot. */

import { expect } from 'bun:test';
import { grammars, type Vec2, type VolumeInput } from '#lib';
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
	const reach = own.opaque.positions.map((x, i, all) => (i % 3 ? 0 : Math.hypot(x, all[i + 2])));
	if (volume === cylinder) expect(Math.max(...reach)).toBeLessThan(cylinder.radius + 1e-5);
	const sites = [{}, { lod: 1 }, { datum: 0.145, floorHeight: 3.333 }] as const;
	for (const site of [...sites, { ...sites[2], lod: 1 } as const])
		expect(slabCrossings(variant(system, {}, volume, site), site)).toBe(0);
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
