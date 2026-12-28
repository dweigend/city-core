/** Assembles a grounded, mitred cantilever shell with balconies, consoles and cast coffers. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import {
	foldBounds,
	type SurfacePoint,
	type WallFrame,
	wallPoint
} from '../core/brutalist-frame.ts';
import { ARRIS, DOWN, PLINTH, patch, WALL } from '../core/brutalist-patch.ts';
import { mitre, ringClearance, wallFrames } from '../core/brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { type BrutalistWriter, outline } from '../core/brutalist-writer.ts';
import { buildDrum } from '../core/drum.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import { levelCrown } from '../core/fold-roof.ts';
import {
	type FoldRing,
	type FoldSite,
	type FoldWall,
	finishFold,
	foldSite,
	type TrayCourse
} from '../core/fold-site.ts';
import { foldBand } from '../core/fold-wall.ts';
import { glazingStyle } from '../core/glazing-seat.ts';
import { castConsoles } from './overhang-consoles.ts';
import { trayCourses } from './overhang-courses.ts';

/** Depth in meters at which a service shaft rises in front of all slabs. */
const SHAFT_DEPTH = 0.06;

/** Fits cantilever courses to a drum or to straight walls with fixed service shafts. */
export function buildOverhang(
	input: BrutalistTier,
	plan: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	if (drum) return buildDrum(input, drum, plan, lod, trayCourses);
	const bounds = foldBounds(input, plan);
	const frames = wallFrames(input);
	const clearance = ringClearance(frames);
	const side = frames.findIndex(({ party }) => !party);
	const walls = frames.map((frame, i) => trayWall(frame, plan, input.seed, lod, i - side));
	const edges = walls.reduce((sum, { stations }) => sum + stations.length - 1, 0);
	const bays = walls.flatMap(({ stations }) => stations).filter(({ opening }) => opening).length;
	const rows = trayCourses(bounds, plan, lod, clearance, edges, bays);
	const courses = walls.length * rows.length;
	const site = foldSite(input, walls, courses * 38, lod === 2 ? 0 : courses * 8);
	const [rim, openings] = trayBody(site, rows, lod, plan.base === 'flush' ? 0 : bounds.base);
	castConsoles(site, rows);
	const inset = rows[rows.length - 1].inset / site.scale;
	levelCrown(site, rim, bounds, inset, [3.65, 3.05].slice(0, plan.cores), plan.covered);
	return finishFold(site, bounds, bays, openings);
}

function trayWall(
	frame: WallFrame,
	design: TierDesign,
	seed: number,
	lod: FacadeLod,
	rank: number
): FoldWall {
	const { width, party } = frame;
	const shaft = rank >= 0 && rank < design.cores;
	const count =
		lod === 2 ? 2 : Math.max(2, Math.min(lod === 0 ? 6 : 4, Math.round(width / design.bay)));
	const margin = Math.max(width * 0.2, Math.min(width, frame.clearance) * 0.24);
	const pitch = (width - 2 * margin) / count;
	const pier = pitch * (0.055 + design.solid * 0.13);
	const stations = Array.from({ length: party ? 0 : count }, (_, i) => {
		const core = shaft && i === Math.floor(count / 2);
		return [
			{ u: margin + i * pitch + pier, fold: core ? 2 : 1, opening: !core },
			{ u: margin + (i + 1) * pitch - pier, fold: core ? 2 : 1 }
		];
	}).flat();
	return {
		frame,
		pitch,
		stations: [{ u: 0, fold: 0 }, ...stations, { u: width, fold: 0 }],
		glass: glazingStyle(pitch, hashSeed(seed, 'tray', frame.key))
	};
}

function trayBody(site: FoldSite, rows: readonly TrayCourse[], lod: FacadeLod, base: number) {
	let rim = trayRing(site, rows[0]);
	patch(site.streams.opaque, outline(rim.flat()), [], DOWN, PLINTH);
	let openings = 0;
	const ribbon = lod === 2 ? 'distant' : 'windows';
	for (const course of rows.slice(1)) {
		const next = trayRing(site, course);
		const style = course.y <= base ? PLINTH : WALL;
		if (course.soffit && lod === 0) coffers(site, rim, next);
		else openings += foldBand(site, [rim, next], style, course.ribbon ? ribbon : undefined);
		rim = next;
	}
	return [rim, openings] as const;
}

function trayRing({ walls }: FoldSite, course: TrayCourse): FoldRing {
	const { y, inset, recess = 0, terrace = 0, crest = y } = course;
	const offset = inset + recess;
	return walls.map(({ frame, stations }, i) => {
		const before = walls[(i + walls.length - 1) % walls.length].frame.party;
		const after = walls[(i + 1) % walls.length].frame.party;
		const left = frame.party || before ? 0 : offset;
		const right = frame.party || after ? 0 : offset;
		const first = mitre(frame.start, left, left);
		const last = mitre(frame.end, right, right);
		// A balcony runs out toward a party wall, whose own plane never dips behind the parapet.
		const pinned = (beside: boolean) => (frame.party || beside ? Math.max(y, crest) : y);
		const start = wallPoint(frame, first.back, pinned(before), first.depth);
		const end = wallPoint(frame, frame.width - last.back, pinned(after), last.depth);
		if (frame.party) return [start, end];
		const middle = stations.slice(1, -1).map(({ u, fold }) => {
			const cut = i === 0 && u > frame.width / 2 ? terrace : 0;
			if (fold === 2) return wallPoint(frame, u, Math.max(y, crest), SHAFT_DEPTH);
			return wallPoint(frame, u, y, inset + recess + cut, recess * 0.18);
		});
		return [start, ...middle, end];
	});
}

function coffers({ streams }: FoldSite, low: FoldRing, high: FoldRing): void {
	for (const [i, row] of low.entries()) {
		for (let j = 1; j < row.length; j++)
			coffer(streams.opaque, [row[j - 1], row[j], high[i][j], high[i][j - 1]]);
	}
}

function coffer(opaque: BrutalistWriter, face: readonly SurfacePoint[]): void {
	const [a, b, c, d] = face;
	const reach = Math.min(a.point.distanceTo(d.point), b.point.distanceTo(c.point));
	const width = Math.min(a.point.distanceTo(b.point), c.point.distanceTo(d.point));
	if (reach < 0.28 || width < 0.72) {
		opaque.strip(face, WALL);
		return;
	}
	const rim = [
		[0.24, 0.17],
		[0.76, 0.17],
		[0.76, 0.82],
		[0.24, 0.82]
	].map(([u, v]) => {
		const point = a.point.clone().lerp(b.point, u).lerp(d.point.clone().lerp(c.point, u), v);
		return { point, u: a.u + (b.u - a.u) * u, ao: 0.16 };
	});
	const ceiling = rim.map((vertex) => ({
		...vertex,
		point: vertex.point.clone().setY(vertex.point.y + 0.09),
		ao: 0.31
	}));
	for (let i = 0; i < 4; i++) {
		const next = (i + 1) % 4;
		opaque.strip([face[i], face[next], rim[next], rim[i]], WALL);
		opaque.strip([rim[i], rim[next], ceiling[next], ceiling[i]], WALL);
	}
	opaque.strip(ceiling, ARRIS);
}
