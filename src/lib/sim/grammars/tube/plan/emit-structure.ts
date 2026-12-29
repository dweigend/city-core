/** Parts of the load-bearing layer: columns, beams, braces, crown, stays, decks and trusses. */

import type { TubeWall } from '../core/tube-types.ts';
import { bayBrace, deck, floorBeam, tubularColumn } from '../kit/frame-kit.ts';
import { pipe } from '../kit/pipe.ts';
import { roofTruss } from '../kit/truss-kit.ts';
import { PAINT, steelPaint } from '../tube-paints.ts';
import { braceColor } from './frame-braces.ts';
import { type PostSpot, postLine } from './frame-posts.ts';
import type { TubePart } from './part-budget.ts';
import type { TierPlan } from './tube-plan.ts';
import { wallPart } from './wall-part.ts';

/** Beam radius relative to its columns, at brace nodes and between them. */
const BEAMS = { main: 0.6, minor: 0.34 } as const;
/** Crown sections relative to the head of a column, and smallest head radius in meters. */
const CROWN = { beam: 0.75, brace: 0.45, head: 0.06 } as const;
/** Distance between the levels at which a column changes its radius, in storeys. */
const TAPER_STEP = 3;

/** All parts of the exoskeleton. */
export function structureParts(plan: TierPlan): TubePart[] {
	const { tier, posts, stays, decks, trusses } = plan;
	const paint = PAINT.steel;
	return [
		...columnParts(plan),
		...tier.dressed.flatMap((wall) => {
			const line = postLine(tier, wall, posts);
			return line.length < 2
				? []
				: [...beamParts(plan, wall, line), ...crownParts(plan, wall, line)];
		}),
		...braceParts(plan),
		...stays.map((stay) =>
			wallPart(plan, 'stay', stay, (brush) => {
				const { from, to, radius } = stay;
				pipe(brush, [from, to], { paint, radius, sides: 4, hasCaps: false });
			})
		),
		...decks.map((item) =>
			wallPart(plan, 'deck', item, (brush) => deck(brush, { ...item, paint }))
		),
		...trusses.map((truss) =>
			wallPart(plan, 'truss', truss, (brush) => roofTruss(brush, { ...truss, paint }))
		)
	];
}

/** Columns that taper with their load and continue into the open crown. */
function columnParts(plan: TierPlan): TubePart[] {
	const { tier, posts, crownRise } = plan;
	const hubs = tier.facadeStoreys.slice(1).map(({ y0 }) => y0);
	const steps = tier.storeys.filter(({ index }) => index % TAPER_STEP === 0);
	const levels = [...steps.map(({ y0 }) => y0), tier.height + crownRise];
	return posts.map(({ key, wall, x, radii: sections }) => {
		const radii = [...steps.map(({ index }) => sections[index]), sections[sections.length - 1]];
		const column = { x, z: tier.exo, levels, radii, paint: PAINT.steel, hubs };
		return wallPart(plan, 'column', { key: `post/${key}`, wall }, (brush) =>
			tubularColumn(brush, column)
		);
	});
}

/** Beams on every floor line; those at brace nodes and the roof are stronger. */
function beamParts(plan: TierPlan, wall: TubeWall, line: readonly PostSpot[]): TubePart[] {
	const { tier, braces, posts } = plan;
	const own = braces.filter((brace) => brace.wall === wall);
	const nodes = new Set(own.flatMap(({ y0, y1 }) => [y0, y1]));
	const carriers = new Set(line.map(({ post }) => post.key));
	const feet = posts.filter(({ key }) => carriers.has(key)).map(({ radii }) => radii[0]);
	const column = Math.max(0, ...feet);
	const ends = { x0: line[0].x, x1: line[line.length - 1].x, z: tier.exo, paint: PAINT.steel };
	const levels = [...tier.facadeStoreys.slice(1).map(({ y0 }) => y0), tier.height];
	return levels.map((y) => {
		const isMain = nodes.size === 0 || nodes.has(y) || y === tier.height;
		const radius = column * (isMain ? BEAMS.main : BEAMS.minor);
		const key = `beam/${wall.edgeIndex}/${y.toFixed(2)}`;
		return wallPart(plan, isMain ? 'beam' : 'minorBeam', { key, wall }, (brush) =>
			floorBeam(brush, { ...ends, y, radius })
		);
	});
}

function braceParts(plan: TierPlan): TubePart[] {
	const z = plan.tier.exo;
	return plan.braces.map(({ key, wall, storeys, ...field }) => {
		const kind = storeys > 1 ? 'brace' : 'minorBrace';
		const paint = steelPaint(braceColor(storeys));
		return wallPart(plan, kind, { key: `brace/${key}`, wall }, (brush) =>
			bayBrace(brush, { ...field, z, paint })
		);
	});
}

/** Ring beam on the column heads, braced in every second field or, with mega-braces, in all. */
function crownParts(plan: TierPlan, wall: TubeWall, line: readonly PostSpot[]): TubePart[] {
	const { tier, crownRise, posts, braces } = plan;
	if (crownRise === 0) return [];
	const heads = posts
		.filter((post) => post.wall === wall)
		.map(({ radii }) => radii[radii.length - 1]);
	const head = Math.max(...heads, CROWN.head);
	const [y0, y1, z] = [tier.height, tier.height + crownRise, tier.exo];
	const key = `crown/${wall.edgeIndex}`;
	const ends = { x0: line[0].x, x1: line[line.length - 1].x };
	const beam = { ...ends, y: y1, z, radius: head * CROWN.beam, paint: PAINT.steel };
	const isMega = braces.some(({ storeys }) => storeys > 1);
	const paint = steelPaint(braceColor(isMega ? 2 : 1));
	const fields = line.slice(1).flatMap(({ x: x1 }, i) => {
		return i % 2 === 0 || isMega ? [{ x0: line[i].x, x1 }] : [];
	});
	return [
		wallPart(plan, 'crown', { key, wall }, (brush) => floorBeam(brush, beam)),
		...fields.map(({ x0, x1 }) => {
			const field = { x0, x1, y0, y1, z, radius: head * CROWN.brace, paint };
			const host = { key: `${key}/${x1.toFixed(2)}`, wall };
			return wallPart(plan, isMega ? 'crown' : 'stay', host, (brush) => bayBrace(brush, field));
		})
	];
}
