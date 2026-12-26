/** Fits fold bays and assembles the grounded courses, storeys and system-specific roof. */

import type { Envelope } from '../../envelope/envelope.ts';
import { hashSeed } from '../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import {
	type FoldBounds,
	foldBounds,
	roundedPartyPlanes,
	type WallFrame,
	wallFrames
} from './brutalist-frame.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { ARRIS, DOWN, PLINTH, patch, WALL } from './brutalist-patch.ts';
import { BrutalistWriter, finishBrutalist, type SurfaceStyle } from './brutalist-writer.ts';
import {
	type FoldRing,
	type FoldSite,
	type FoldStation,
	type FoldWall,
	foldBand,
	foldRing
} from './fold-wall.ts';
import { glazingStyle } from './monolith-reveal.ts';
import { outline } from './monolith-walls.ts';

/** Sampling rules of one architectural system at a chosen LOD. */
export interface FoldProfile {
	readonly bays: (width: number, limit: number) => number;
	readonly stations: (pitch: number, index: number) => readonly FoldStation[];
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
	readonly design: BrutalistParams;
}

/** Fits the bays along each exposed wall, then builds and closes the fold shell. */
export function buildFold(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod,
	profileAt: (bounds: FoldBounds) => FoldProfile
): FacadeMesh {
	const frames = wallFrames(envelope);
	const bounds = foldBounds(envelope, design);
	const profile = profileAt(bounds);
	const party = roundedPartyPlanes(frames);
	const { datum, floorHeight, seed } = envelope;
	const scale = Math.min(
		1,
		...frames.map(({ width, clearance }) => Math.min(width, clearance) / 4)
	);
	const limit = bayLimit(bounds, frames.length, lod);
	const walls = frames.map((frame, i) =>
		fitWall(frame, profile, limit, seed, design.cut === 1 && i === 0)
	);
	const streams = {
		opaque: new BrutalistWriter(datum, floorHeight, frames.length * (lod === 2 ? 185 : 720), party),
		glass: new BrutalistWriter(datum, floorHeight, lod === 2 ? 0 : frames.length * 96, party)
	};
	const site = { walls, streams, floor: floorHeight, datum: bounds.datum, scale };
	const [body, openings] = buildBody({ site, bounds, profile, design }, lod);
	profile.roof(site, body);
	const visible = walls.filter(({ frame }) => !frame.party);
	return finishBrutalist(
		streams,
		{
			walls: visible.length,
			bays: visible.reduce((count, { frame, pitch }) => count + Math.round(frame.width / pitch), 0),
			floors: visible.length * Math.floor(bounds.height / floorHeight),
			openings
		},
		lod
	);
}

function bayLimit({ height, floor }: FoldBounds, walls: number, lod: FacadeLod): number {
	if (lod === 2) return 2;
	const spread = 500 / Math.max(4, walls);
	return Math.max(2, Math.min(16, Math.floor(spread / Math.min(24, height / floor))));
}

function fitWall(
	frame: WallFrame,
	profile: FoldProfile,
	limit: number,
	seed: number,
	cut: boolean
): FoldWall {
	const count = frame.party ? 0 : profile.bays(frame.width, limit);
	const pitch = frame.width / Math.max(1, count);
	const stations: FoldStation[] = [{ u: 0, fold: 0 }];
	for (let i = 0; i < count; i++) {
		const bay = profile.stations(pitch, i).map((station) => ({
			...station,
			u: i * pitch + station.u,
			opening: station.opening && !(cut && i === count - 1)
		}));
		stations.push(...bay);
	}
	stations.push({ u: frame.width, fold: 0 });
	const glass = glazingStyle(pitch, hashSeed(seed, 'fold-wall', frame.key));
	return { frame, stations, pitch, glass };
}

function buildBody(body: Body, lod: FacadeLod): [FoldRing, number] {
	const { site, bounds, profile, design } = body;
	const { base, head } = bounds;
	const battered = design.base === 'battered';
	const ground = foldRing(site, { y: 0, inset: battered ? 0 : 0.075 });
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
	const { site, design, bounds } = body;
	const { base, datum, floor } = bounds;
	if (design.base === 'battered') {
		const shoulder = foldRing(site, { y: base * 0.74, inset: 0.46 });
		foldBand(site, [ground, shoulder], PLINTH);
		foldBand(site, [shoulder, transfer], ARRIS);
		return 0;
	}
	if (!glaze) return foldBand(site, [ground, transfer], PLINTH);
	const arcade = design.base === 'arcade';
	const level = datum + floor * Math.floor(-datum / floor);
	const sill = Math.max(base * 0.09, level + 0.06);
	const head = Math.min(base * (arcade ? 0.9 : 0.76), level + floor - 0.06);
	if (head - sill <= base * 0.25) return foldBand(site, [ground, transfer], PLINTH);
	const low = bodyRing(body, sill);
	const high = bodyRing(body, head);
	foldBand(site, [ground, low], PLINTH);
	foldBand(site, [high, transfer], arcade ? ARRIS : PLINTH);
	return foldBand(site, [low, high], PLINTH, arcade ? 'arcade' : 'windows');
}

function storeys(body: Body, transfer: FoldRing): [FoldRing, number] {
	const { base, head, datum, floor } = body.bounds;
	const { design } = body;
	const first = Math.floor((base - datum) / floor + 1e-8);
	const last = Math.ceil((head - datum) / floor);
	const step = Math.max(1, Math.ceil((last - first) / 24));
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
