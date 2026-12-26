/** Builds tapered, conical and spherical Brutalist tiers, and plain shells for oversized ones. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { edgeNormal } from '../../envelope/ring-mitre.ts';
import { sampleProfileRing } from '../../envelope/volume-profile.ts';
import { hashSeed } from '../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { roundedPartyPlanes, type WallFrame } from './brutalist-frame.ts';
import { ARRIS, DOWN, PLINTH, patch, ROOF, UP, WALL } from './brutalist-patch.ts';
import { STRAIGHT, wallFrames } from './brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';
import {
	type BrutalistStreams,
	brutalistStreams,
	finishBrutalist,
	type SurfacePoint,
	type SurfaceStyle
} from './brutalist-writer.ts';
import { glazingStyle } from './monolith-reveal.ts';
import { roofDeck } from './monolith-roof.ts';
import { outline } from './monolith-walls.ts';
import { writeCell } from './profile-cells.ts';
import { type ProfileDetail, type ProfileRow, profileRows } from './profile-rows.ts';
import {
	inscribedRadius,
	type ProfileChart,
	profileChart,
	profileSection,
	type Section
} from './profile-sections.ts';

interface Loft {
	readonly tier: BrutalistTier;
	readonly design: TierDesign;
	readonly detail: ProfileDetail;
	readonly chart: ProfileChart;
	readonly streams: BrutalistStreams;
}

const COARSENESS = [1, 2, 4, 8] as const;
/** Parapet width and height in meters, and its largest share of the top's inscribed radius. */
const PARAPET = { width: 0.45, height: 0.55, share: 0.15 } as const;

/**
 * Lofts the tier through its floor lines and simplifies until it fits the mesh share. A vertical
 * tier at LOD 2 yields its bare outline, the last resort for rings with very many walls.
 */
export function buildProfile(tier: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	const [vertices, triangles] = design.limits;
	const trials = ([0, 1, 2] as const)
		.slice(lod)
		.flatMap((level) => COARSENESS.map((coarse) => ({ lod: level, coarse })));
	let mesh = loft(tier, design, trials[0]);
	for (const detail of trials.slice(1)) {
		if (mesh.stats.vertices <= vertices && mesh.stats.triangles <= triangles) break;
		mesh = loft(tier, design, detail);
	}
	return mesh;
}

function loft(tier: BrutalistTier, design: TierDesign, detail: ProfileDetail): FacadeMesh {
	const { profile } = tier.volume;
	const party = profile ? [] : roundedPartyPlanes(wallFrames(tier));
	const streams = brutalistStreams(tier, 4096, detail.lod === 2 ? 0 : 1024, party);
	const chart = profileChart(tier, design, detail);
	const site: Loft = { tier, design, detail, chart, streams };
	const rows = profileRows(tier, design, detail);
	const sections = rows.map((row) => profileSection(chart, row));
	let openings = 0;
	for (let i = 1; i < rows.length; i++)
		openings += band(site, rows[i - 1], sections[i - 1], sections[i]);
	const ground = design.base === 'flush' ? WALL : PLINTH;
	cap(site, sections[0], DOWN, ground);
	crown(site, rows[rows.length - 1], sections[sections.length - 1]);
	const exposed = chart.bays.filter((_, i) => !chart.party[i]);
	const storeys = Math.floor((tier.volume.topY - tier.volume.bottomY) / tier.floorHeight);
	return finishBrutalist(streams, {
		walls: exposed.length,
		bays: exposed.reduce((sum, bays) => sum + bays, 0),
		floors: storeys * exposed.length,
		openings
	});
}

function band(site: Loft, row: ProfileRow, low: Section, high: Section): number {
	const { chart, streams, tier, design, detail } = site;
	const ring = sampleProfileRing(chart.stations, row.y);
	const clearance = inscribedRadius(ring) * 0.3;
	let openings = 0;
	for (const [i, side] of chart.sides.entries()) {
		const key = `${tier.key}/e${chart.corners[i]}`;
		const pitch = chart.round ? design.bay : bandWidth(low[i]) / chart.bays[i];
		const glass = glazingStyle(pitch, hashSeed(tier.seed, 'profile', key));
		const finish = bandFinish(site, row, i, low[i]);
		const framed = detail.lod === 0;
		const { level } = row;
		const cell = { key, seed: tier.seed, level, clearance, framed, finish, glass };
		for (let bay = 0; bay < side.length - 1; bay++) {
			const corners = [low[i][bay], low[i][bay + 1], high[i][bay + 1], high[i][bay]] as const;
			const open = row.glazed && side[bay].open;
			openings += writeCell(streams, corners, design, { ...cell, bay, open });
		}
	}
	return openings;
}

/** Selects the course finish; distant walls carry the metric window pitch and wall width. */
function bandFinish(
	{ chart, detail, design }: Loft,
	{ plinth }: ProfileRow,
	i: number,
	side: readonly SurfacePoint[]
) {
	if (chart.party[i]) return WALL;
	if (plinth) return PLINTH;
	if (detail.lod < 2) return WALL;
	const width = bandWidth(side);
	if (chart.round) return { ...WALL, pitch: design.bay, key: width * chart.sides.length };
	return { ...WALL, pitch: width / chart.bays[i], key: width };
}

function bandWidth(side: readonly SurfacePoint[]): number {
	return side[side.length - 1].u - side[0].u;
}

/** Closes a flat end; a section that shrinks to its pole is already closed. */
function cap({ streams }: Loft, section: Section, normal: Vector3, style: SurfaceStyle): void {
	const rim = section.flatMap((side) => side.slice(0, -1));
	if (rim[0].point === rim[1].point) return;
	patch(streams.opaque, rim, [], normal, style);
}

function crown(site: Loft, row: ProfileRow, top: Section): void {
	const { chart, design, streams, tier, detail } = site;
	const ring = chart.corners.map((i) => sampleProfileRing(chart.stations, row.y)[i]);
	const width = Math.min(PARAPET.width, inscribedRadius(ring) * PARAPET.share);
	const simple = !tier.volume.profile || design.covered || detail.coarse > 1;
	if (simple || width < PARAPET.width / 2) {
		cap(site, top, UP, ROOF);
		return;
	}
	const { bottomY, topY } = tier.volume;
	const deck = topY - Math.min(PARAPET.height, (topY - bottomY) * 0.2);
	const lip = profileSection(chart, { ...row, inset: width }, true);
	const rim = profileSection(chart, { ...row, inset: width }, true, deck);
	joinSections(streams, top, lip);
	joinSections(streams, lip, rim);
	roofDeck(streams.opaque, deckFrame(tier, ring), outline(rim.flat()), {
		y: deck - bottomY,
		margin: width * 1.25,
		heights: [3.65, 2.45].slice(0, design.cores)
	});
}

function joinSections({ opaque }: BrutalistStreams, low: Section, high: Section): void {
	for (const [i, side] of low.entries()) {
		for (let j = 1; j < side.length; j++)
			opaque.strip([side[j - 1], side[j], high[i][j], high[i][j - 1]], ARRIS);
	}
}

/** Charts the top section from its first side, so that roof cores align with a wall. */
function deckFrame({ key, volume }: BrutalistTier, ring: readonly (readonly [number, number])[]) {
	const [[x, z], [nextX, nextZ]] = ring;
	const origin = new Vector3(x, volume.bottomY, z);
	const along = new Vector3(nextX - x, 0, nextZ - z);
	const width = along.length();
	const [normalX, normalZ] = edgeNormal(ring, 0);
	const reach = inscribedRadius(ring) * 2;
	return {
		key,
		origin,
		along: along.normalize(),
		normal: new Vector3(normalX, 0, normalZ),
		width,
		reach,
		clearance: reach,
		party: false,
		start: STRAIGHT,
		end: STRAIGHT
	} satisfies WallFrame;
}
