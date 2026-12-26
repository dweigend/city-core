/** Plumb concrete ridges, parabolic wind-moment valleys and a hollow Fisac crown. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { FoldBounds } from '../core/brutalist-frame.ts';
import { ARRIS } from '../core/brutalist-patch.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { buildFold } from '../core/fold-body.ts';
import type { FoldProfile } from '../core/fold-fit.ts';
import { type CrownCourse, foldRoof, hollowCrown } from '../core/fold-roof.ts';
import type { FoldStation } from '../core/fold-site.ts';

const CHAMFER = 0.075;

/** Builds pleated curtain walls and a deeply undercut crown in one of three profiles. */
export function buildPleat(input: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	return buildFold(input, design, lod, (bounds) => pleatProfile(bounds, design, lod));
}

function pleatProfile(bounds: FoldBounds, design: TierDesign, lod: FacadeLod): FoldProfile {
	const { base, head, height } = bounds;
	return {
		bays: (width, limit) => Math.min(limit, Math.max(1, Math.round(width / design.bay))),
		stations: (pitch) => pleatStations(pitch, design.solid, lod),
		depth: ({ fold }, { frame, pitch }, y) => {
			const extent = Math.min(design.depth, frame.clearance * 0.29, pitch * 0.62);
			if (fold < 0) return Math.min(CHAMFER, extent * 0.16);
			const rise = 1 - y / head;
			const taper = design.gradient < 0 ? 1 - rise ** 2 : rise ** 2;
			const tip = extent * 0.22;
			return fold * (tip + (extent - tip) * Math.abs(design.gradient) * taper);
		},
		curved: lod === 0,
		coarse: [base + (head - base) * 0.47],
		roof: (site, body) => {
			const profile = pleatCrown(bounds, lod, site.scale, design.covered);
			const cores = [6.4, 5.1].slice(0, design.cores).map((rise) => Math.min(rise, height * 0.5));
			foldRoof(site, body, profile, cores);
		}
	};
}

function pleatStations(pitch: number, solid: number, lod: FacadeLod): FoldStation[] {
	const center = pitch / 2;
	const valley = pitch * (1 - solid) * 0.38;
	const neck = pitch * (0.44 - solid * 0.17);
	const arris = Math.min(CHAMFER, (neck - valley) * 0.24);
	const stations: FoldStation[] = [{ u: center - neck, fold: 0, arris: lod === 0 }];
	if (lod === 0) stations.push({ u: center - neck + arris, fold: -1 });
	stations.push({ u: center - valley, fold: 1, opening: true }, { u: center + valley, fold: 1 });
	if (lod === 0) stations.push({ u: center + neck - arris, fold: -1, arris: true });
	stations.push({ u: center + neck, fold: 0 });
	return stations;
}

function pleatCrown(
	{ height, head }: FoldBounds,
	lod: FacadeLod,
	scale: number,
	covered: boolean
): CrownCourse[] {
	const rise = height - head;
	const lip = Math.min(CHAMFER, rise * 0.04);
	const waist = { y: head + rise * 0.33, inset: 0.72 };
	const fascia = { y: head + rise * 0.66, inset: 0 };
	const cap = { y: height, inset: lip, style: ARRIS };
	const scores =
		lod === 0
			? [
					{
						y: head + rise * 0.14,
						inset: 0.36,
						relief: ({ fold }: FoldStation) => Math.max(0, fold) * 0.11 * scale
					},
					waist,
					{ y: head + rise * 0.43, inset: 0.72, style: ARRIS },
					fascia,
					{ y: height - lip, inset: 0 }
				]
			: [waist, fascia];
	if (covered) return [...scores, cap];
	return [...scores, cap, ...hollowCrown(cap, height - rise * 0.26, 0.54, lip)];
}
