/** Assembles the grounded courses, storeys and system-specific roof of a fold shell. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { type FoldBounds, foldBounds } from './brutalist-frame.ts';
import { ARRIS, DOWN, PLINTH, patch, WALL } from './brutalist-patch.ts';
import { wallFrames } from './brutalist-ring.ts';
import { type BrutalistTier, hasRecessedFoot, type TierDesign } from './brutalist-tier.ts';
import { outline, type SurfaceStyle } from './brutalist-writer.ts';
import type { DrumFrame } from './drum-shell.ts';
import { DRUM_SIDES, type FoldProfile, fitFold, storeyStep } from './fold-fit.ts';
import { soffitDrum } from './fold-roof.ts';
import { type FoldRing, type FoldSite, finishFold, foldSite } from './fold-site.ts';
import { foldBand, foldRing } from './fold-wall.ts';

interface Body {
	readonly site: FoldSite;
	readonly bounds: FoldBounds;
	readonly profile: FoldProfile;
	readonly design: TierDesign;
	readonly detail: number;
}

/** Fits the bays along each exposed wall, or around a drum, then builds and closes the fold shell. */
export function buildFold(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	profileAt: (bounds: FoldBounds, detail: number) => FoldProfile,
	drum?: DrumFrame
): FacadeMesh {
	const frames = drum ? [drum] : wallFrames(tier);
	const bounds = foldBounds(tier, design);
	const { walls, profile, detail } = fitFold(frames, bounds, design, lod, tier.seed, profileAt);
	const sides = drum ? DRUM_SIDES : frames.length;
	const site = foldSite(tier, walls, sides * (lod === 2 ? 185 : 720), lod === 2 ? 0 : sides * 96);
	const [ground, body, openings] = buildBody({ site, bounds, profile, design, detail }, lod);
	if (drum) soffitDrum(site, bounds, ground, body, design, drum);
	else profile.roof(site, body);
	const exposed = walls.filter(({ frame }) => !frame.party);
	const bays = exposed.reduce(
		(count, { frame, pitch }) => count + Math.round(frame.width / pitch),
		0
	);
	return finishFold(site, bounds, bays, openings);
}

/** Builds all courses below the crown; returns the ground ring, the top ring and the openings. */
function buildBody(body: Body, lod: FacadeLod): [FoldRing, FoldRing, number] {
	const { site, profile, design } = body;
	const { base, head } = body.bounds;
	const ground = foldRing(site, { y: 0, inset: hasRecessedFoot(design.base) ? 0.075 : 0 });
	// A drum closes its round ground together with its crown.
	if (!site.walls[0].frame.circle)
		patch(site.streams.opaque, outline(ground.flat()), [], DOWN, PLINTH);
	const transfer = bodyRing(body, base);
	if (lod === 2) {
		const rows = [transfer, ...profile.coarse.map((y) => bodyRing(body, y)), bodyRing(body, head)];
		buildBase(body, ground, transfer, false);
		for (let i = 1; i < rows.length; i++) foldBand(site, [rows[i - 1], rows[i]], WALL, 'distant');
		return [ground, rows[rows.length - 1], 0];
	}
	const openings = buildBase(body, ground, transfer, true);
	const [top, floors] = storeys(body, transfer);
	return [ground, top, openings + floors];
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
	const { design, profile } = body;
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
		const banded = !profile.plain && (level - first) % design.order === 0;
		const slab = bodyRing(body, low);
		between(body, y, low, tail, slab, banded ? ARRIS : WALL);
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
	const { depth, shade, shear } = profile;
	return foldRing(site, {
		y,
		relief: (station, wall) => depth(station, wall, y),
		shade: shade && ((station, wall) => shade(station, wall, y)),
		shear: shear && ((station, wall) => shear(station, wall, y))
	});
}
