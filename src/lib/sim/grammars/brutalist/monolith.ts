/** Assembles a deterministic, closed Monolith facade in one of three detail profiles. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh, FacadeStats } from '../facade/facade-types.ts';
import { roundedPartyPlanes, wallFrames } from './brutalist-frame.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { BrutalistWriter, VERTEX_LIMIT } from './brutalist-writer.ts';
import { cornerReveal } from './monolith-corner.ts';
import { planMonolith } from './monolith-layout.ts';
import { monolithRoof } from './monolith-roof.ts';
import { type MonolithSite, monolithWalls } from './monolith-walls.ts';

const OPAQUE_PER_WALL = [260, 145, 95] as const;
const GLASS_PER_WALL = [130, 20, 12] as const;
const LIMITS = [
	[60000, 48000],
	[20000, 14000],
	[3200, 1600]
] as const;

/** Builds watertight concrete and optical glazing from the authored volume and design. */
export function buildMonolith(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod
): FacadeMesh {
	const frames = wallFrames(envelope);
	const {
		volume: { bottomY, topY },
		datum,
		floorHeight,
		seed
	} = envelope;
	const height = topY - bottomY;
	const plan = planMonolith(frames, height, floorHeight, datum - bottomY, design, seed, lod);
	const party = roundedPartyPlanes(frames);
	const streams = {
		opaque: new BrutalistWriter(
			datum,
			floorHeight,
			160 + OPAQUE_PER_WALL[lod] * frames.length,
			party
		),
		glass: new BrutalistWriter(datum, floorHeight, 16 + GLASS_PER_WALL[lod] * frames.length, party)
	};
	const footprintScale = Math.min(
		1,
		...frames.map(({ clearance, width }) => Math.min(clearance, width) / 2.5)
	);
	const site = { frames, plan, streams, lod, footprintScale };
	monolithWalls(site, design.base);
	cornerReveal(streams, frames, plan, lod);
	monolithRoof(site, design.cores);
	const opaque = streams.opaque.finish();
	const glass = streams.glass.finish();
	const vertices = opaque.vertexCount + glass.vertexCount;
	const triangles = opaque.triangleCount + glass.triangleCount;
	const [vertexCap, triangleCap] = LIMITS[lod];
	if (vertices >= VERTEX_LIMIT || vertices > vertexCap || triangles > triangleCap) {
		throw new RangeError(`Brutalist Monolith LOD ${lod} exceeds its combined mesh budget`);
	}
	return { opaque, glass, stats: { ...count(site), vertices, triangles } };
}

function count({ frames, plan }: MonolithSite): Omit<FacadeStats, 'vertices' | 'triangles'> {
	const walls = frames.filter(({ party }) => !party).length;
	return {
		walls,
		bays: plan.walls.reduce((sum, wall) => sum + wall.bays, 0),
		floors: walls * Math.floor(plan.height / plan.floor),
		openings: plan.walls.reduce(
			(sum, wall) => sum + wall.body.length + wall.ground.length,
			Number(!!plan.corner)
		)
	};
}
