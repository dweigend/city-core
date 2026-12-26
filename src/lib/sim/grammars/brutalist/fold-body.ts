/** Fits fold bays and assembles the grounded courses, storeys and system-specific roof. */

import { hashSeed } from '../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { type FoldBounds, foldBounds, type WallFrame } from './brutalist-frame.ts';
import { ARRIS, DOWN, PLINTH, patch, WALL } from './brutalist-patch.ts';
import { wallFrames } from './brutalist-ring.ts';
import { type BrutalistTier, hasRecessedFoot, type TierDesign } from './brutalist-tier.ts';
import type { SurfaceStyle } from './brutalist-writer.ts';
import { finishFold, foldSite } from './fold-roof.ts';
import type { FoldStation, FoldWall } from './fold-wall.ts';
import { type FoldRing, type FoldSite, foldBand, foldRing } from './fold-wall.ts';
import { glazingStyle } from './monolith-reveal.ts';
import { outline } from './monolith-walls.ts';
import { courseBudget } from './overhang-courses.ts';

/** Sampling rules of one architectural system at a chosen LOD. */
export interface FoldProfile {
	readonly bays: (width: number, limit: number) => number;
	readonly stations: (pitch: number, index: number, count: number) => readonly FoldStation[];
	readonly depth: (station: FoldStation, wall: FoldWall, y: number) => number;
	/** Turning elevations retained inside detailed courses. */
	readonly turns?: readonly number[];
	/** Whether to subdivide curved jambs. */
	readonly curved?: boolean;
	/** Intermediate elevations of the far silhouette. */
	readonly coarse: readonly number[];
	readonly roof: (site: FoldSite, body: FoldRing) => void;
}

interface Body {
	readonly site: FoldSite;
	readonly bounds: FoldBounds;
	readonly profile: FoldProfile;
	readonly design: TierDesign;
	readonly detail: number;
}

/** Fits the bays along each exposed wall, then builds and closes the fold shell. */
export function buildFold(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	profileAt: (bounds: FoldBounds, detail: number) => FoldProfile
): FacadeMesh {
	const frames = wallFrames(tier);
	const bounds = foldBounds(tier, design);
	const spread = 500 / Math.max(4, frames.length);
	const heightInFloors = Math.min(24, bounds.height / bounds.floor);
	const limit = lod === 2 ? 2 : Math.max(2, Math.min(16, Math.floor(spread / heightInFloors)));
	let detail = 0;
	let profile: FoldProfile;
	let walls: FoldWall[];
	do {
		detail++;
		profile = profileAt(bounds, detail);
		const bayCap = Math.ceil(limit / detail);
		walls = frames.map((frame, i) =>
			fitWall(frame, profile, bayCap, tier.seed, design.cut === 1 && i === 0)
		);
	} while (detail < 24 && !fitsFold(walls, profile, bounds, design, lod, detail));
	const reserve = frames.length * (lod === 2 ? 185 : 720);
	const site = foldSite(tier, walls, reserve, lod === 2 ? 0 : frames.length * 96);
	const [body, openings] = buildBody({ site, bounds, profile, design, detail }, lod);
	profile.roof(site, body);
	const exposed = walls.filter(({ frame }) => !frame.party);
	const bays = exposed.reduce(
		(count, { frame, pitch }) => count + Math.round(frame.width / pitch),
		0
	);
	return finishFold(site, bounds, bays, openings);
}

function fitsFold(
	walls: FoldWall[],
	profile: FoldProfile,
	bounds: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	detail: number
): boolean {
	const edges = walls.reduce((sum, { stations }) => sum + stations.length - 1, 0);
	const budget = courseBudget(lod, design, edges, lod === 0 ? 9 : 6);
	if (lod === 2) return (3 + profile.coarse.length) * edges <= budget;
	const { base, head, datum, floor } = bounds;
	const levels = Math.ceil((head - datum) / floor) - Math.floor((base - datum) / floor + 1e-8);
	const floors = Math.ceil(levels / storeyStep(levels, detail));
	const openings = walls
		.flatMap(({ stations }) => stations)
		.filter(({ opening }) => opening).length;
	const bands = 4 + floors * (profile.curved ? 3 : 2) + (profile.turns?.length ?? 0);
	return bands * edges + (floors + 1) * 4 * openings <= budget;
}

function storeyStep(levels: number, detail: number): number {
	return detail * Math.max(1, Math.ceil(levels / 24));
}

function fitWall(frame: WallFrame, rule: FoldProfile, cap: number, seed: number, cut: boolean) {
	const count = frame.party ? 0 : rule.bays(frame.width, cap);
	const pitch = frame.width / Math.max(1, count);
	const stations: FoldStation[] = [{ u: 0, fold: 0 }];
	for (let i = 0; i < count; i++) {
		for (const station of rule.stations(pitch, i, count)) {
			const opening = station.opening && !(cut && i === count - 1);
			stations.push({ ...station, u: i * pitch + station.u, opening });
		}
	}
	stations.push({ u: frame.width, fold: 0 });
	const glass = glazingStyle(pitch, hashSeed(seed, 'fold-wall', frame.key));
	return { frame, stations, pitch, glass };
}

function buildBody(body: Body, lod: FacadeLod): [FoldRing, number] {
	const { site, profile, design } = body;
	const { base, head } = body.bounds;
	const ground = foldRing(site, { y: 0, inset: hasRecessedFoot(design.base) ? 0.075 : 0 });
	patch(site.streams.opaque, outline(ground.flat()), [], DOWN, PLINTH);
	const transfer = bodyRing(body, base);
	if (lod === 2) {
		const rows = [transfer, ...profile.coarse.map((y) => bodyRing(body, y)), bodyRing(body, head)];
		buildBase(body, ground, transfer, false);
		for (let i = 1; i < rows.length; i++) foldBand(site, [rows[i - 1], rows[i]], WALL, 'distant');
		return [rows[rows.length - 1], 0];
	}
	const openings = buildBase(body, ground, transfer, true);
	const [top, floors] = storeys(body, transfer);
	return [top, openings + floors];
}

function buildBase(body: Body, ground: FoldRing, transfer: FoldRing, glaze: boolean): number {
	const { site, design } = body;
	const { base, datum, floor } = body.bounds;
	if (design.base === 'battered') {
		const shoulder = foldRing(site, { y: base * 0.74, inset: 0.46 });
		foldBand(site, [ground, shoulder], PLINTH);
		foldBand(site, [shoulder, transfer], ARRIS);
		return 0;
	}
	const finish = design.base === 'flush' ? WALL : PLINTH;
	if (!glaze) return foldBand(site, [ground, transfer], finish);
	const arcade = design.base === 'arcade';
	const level = datum + floor * Math.floor(-datum / floor);
	const sill = Math.max(base * 0.09, level + 0.06);
	const head = Math.min(base * (arcade ? 0.9 : 0.76), level + floor - 0.06);
	if (head - sill <= base * 0.25) return foldBand(site, [ground, transfer], finish);
	const low = bodyRing(body, sill);
	const high = bodyRing(body, head);
	foldBand(site, [ground, low], finish);
	foldBand(site, [high, transfer], arcade ? ARRIS : finish);
	return foldBand(site, [low, high], finish, arcade ? 'arcade' : 'windows');
}

function storeys(body: Body, transfer: FoldRing): [FoldRing, number] {
	const { base, head, datum, floor } = body.bounds;
	const { design } = body;
	const first = Math.floor((base - datum) / floor + 1e-8);
	const last = Math.ceil((head - datum) / floor);
	const step = storeyStep(last - first, body.detail);
	const margin = Math.min(0.185, floor * 0.12);
	let y = base;
	let tail = transfer;
	let openings = 0;
	for (let level = first; level < last; level += step) {
		const low = Math.max(base + margin, datum + level * floor + margin);
		const high = Math.min(head - margin, datum + (level + 1) * floor - margin);
		if (high - low < Math.min(0.32, floor * 0.36)) continue;
		const style = (level - first) % design.order === 0 ? ARRIS : WALL;
		const slab = bodyRing(body, low);
		between(body, y, low, tail, slab, style);
		tail = bodyRing(body, high);
		openings += between(body, low, high, slab, tail, WALL, true);
		y = high;
	}
	const top = bodyRing(body, head);
	between(body, y, head, tail, top, WALL);
	return [top, openings];
}

function between(
	body: Body,
	low: number,
	high: number,
	start: FoldRing,
	end: FoldRing,
	style: SurfaceStyle,
	open = false
): number {
	const turns = body.profile.turns?.filter((y) => y > low + 1e-5 && y < high - 1e-5) ?? [];
	if (open && body.profile.curved) turns.push((low + high) / 2);
	const rows = turns.map((y) => bodyRing(body, y));
	return foldBand(body.site, [start, ...rows, end], style, open ? 'windows' : undefined);
}

function bodyRing({ site, profile }: Body, y: number): FoldRing {
	return foldRing(site, { y, relief: (station, wall) => profile.depth(station, wall, y) });
}
