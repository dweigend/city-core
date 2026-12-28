/** Printed clay ribs that swing up a battered wall between its openings. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, trace } from '../core/eco-curve.ts';
import { clamp, type EcoTier } from '../core/eco-layout.ts';
import { buildMember } from '../core/eco-member.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Bundles of ribs on the axes of one wall. */
export interface RibSpec {
	readonly tier: EcoTier;
	/** Wall positions of the bundles in meters. */
	readonly borders: readonly number[];
	/** Depth of the wall face by height, in meters. */
	readonly faceAt: (y: number) => number;
	/** Half width of the solid wall around every axis in meters. */
	readonly free: number;
	/** Scales number, thickness and swing of the ribs, `[0, 1]`. */
	readonly activity: number;
	/** Triangles available per bundle. */
	readonly room: number;
}

/** `matMeta.z` of warm earth accents. */
const WARM = 0.5;
/** Height of one full swing in meters. */
const WAVE_HEIGHT = 7;
const MAX_RIBS = 4;
/** Samples per swing at LOD 0 and 1; three-sided ribs need six triangles for each. */
const SAMPLES = [9, 3, 3] as const;
const SAMPLE_TRIANGLES = 6;

/** Builds one bundle per axis; ribs of a bundle swing in parallel and never touch the openings. */
export function buildRibs(surface: OrganicSurface, spec: RibSpec): void {
	const { tier, borders, faceAt, free, activity, room } = spec;
	const { facadeY0, height } = tier;
	const span = height - facadeY0;
	const samples = Math.max(2, Math.round((span / WAVE_HEIGHT) * SAMPLES[surface.lod]));
	const wanted = 1 + Math.round(activity * (MAX_RIBS - 1));
	const affordable = Math.floor(room / (samples * SAMPLE_TRIANGLES));
	const count = clamp(Math.min(wanted, affordable), 1, MAX_RIBS);
	const radius = Math.min(0.06 + 0.1 * activity, free * 0.3);
	const pitch = count > 1 ? Math.min(radius * 2.6, (free * 1.1) / (count - 1)) : 0;
	const swing =
		Math.max(0, free - radius - (pitch * (count - 1)) / 2) * Math.min(1, activity * 1.6);
	surface.paint(0.7, WARM, 0.95);
	for (const border of borders) {
		for (let i = 0; i < count; i++) {
			const axis = border + (i - (count - 1) / 2) * pitch;
			const path = trace(samples, (t): Point => {
				const y = facadeY0 + span * t;
				const turn = (y / WAVE_HEIGHT) * Math.PI * 2;
				return [axis + swing * Math.sin(turn), y, faceAt(y) + radius * 0.2];
			});
			buildMember(surface, { path, radius, sides: 3, role: MaterialRole.accent });
		}
	}
}
