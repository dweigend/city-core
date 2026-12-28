/**
 * Brick jaali and claustra (G05): masonry piers and bands carry the load. Porous screens stand
 * storey by storey between them and open where the field asks for light and air.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildDistantFacade } from '../core/eco-distant.ts';
import {
	buildBackdrop,
	frameWalls,
	planterDetail,
	recessOf,
	triangleShare
} from '../core/eco-frame.ts';
import {
	type BaySpan,
	clamp,
	type EcoContext,
	type EcoTier,
	rollOf,
	type StoreyGroup
} from '../core/eco-layout.ts';
import { buildPier, buildPlanterBox } from '../core/eco-member.ts';
import {
	halfWidthAt,
	type Opening,
	type OpeningKind,
	type WallField
} from '../core/eco-opening.ts';
import { resolveTopology } from '../eco-params.ts';
import { buildScreen, FACE, type MasonryFrame } from './jaali-claustra-infill.ts';
import { buildLoggia } from './jaali-claustra-loggia.ts';

/** Height of the masonry bands. */
const BAND = 0.36;
/** Outer face of the piers. */
const PIER_FACE = 0.1;
/** `matMeta.z` of terracotta masonry. */
const TERRACOTTA = 0.5;
/** Reference height behind `RESERVE`. */
const STOREY = 3;
/** Triangles per storey bay for windows, bands and piers at LOD 0 and 1. */
const RESERVE = [28, 9, 0] as const;

/** Builds piers, bands, porous screens and planted loggias on every dressed wall. */
export function buildJaaliClaustra(context: EcoContext, tier: EcoTier): void {
	const { depth, solid, bay } = context.params;
	const topology = resolveTopology(context.params);
	for (const frame of frameWalls(context, tier)) {
		const pier = (0.12 + 0.36 * solid) * clamp(bay / 5, 0.8, 1.4);
		if (context.lod === 2) {
			const drop = { waffle: 0.4, diamond: 0.55, arch: 0.7, ovoid: 0.85 }[topology as 'arch'];
			buildDistantFacade(frame, { reach: 0.14 + 0.1 * depth, drop, pilaster: pier });
			continue;
		}
		const inset = recessOf(frame, 0.45 + 0.8 * depth);
		const leaf = Math.min(0.14 + 0.16 * depth, inset * 0.6);
		buildWall({ ...frame, topology, pier, inset, leaf });
	}
}

function buildWall(frame: MasonryFrame): void {
	const { context, tier, wall, opaque, inset, pier, borders, groups, cells } = frame;
	// Procedural cells do behind turned blocks, which pay for more courses with the triangles saved.
	const isDense = frame.topology === 'diamond';
	const host = isDense ? { ...frame, context: { ...context, lod: 1 as const } } : frame;
	buildBackdrop(host, inset, { solid: Math.min(context.params.solid, 0.45), sill: 0.3 }, true);
	const role = MaterialRole.accent;
	opaque.paint(0.45, TERRACOTTA, 0.95);
	for (const x of borders) {
		const y = [tier.facadeY0, tier.height] as const;
		buildPier(opaque, { x, half: pier, y, z: [-inset, PIER_FACE], role });
	}
	for (const { y1 } of tier.facadeStoreys) {
		const isBand = groups.some((group) => group.y1 === y1);
		const front = isBand ? PIER_FACE + 0.08 : FACE - frame.leaf - 0.05;
		const y0 = y1 - (isBand ? BAND : 0.25);
		opaque.sweep([role, role, role, null], [0, wall.width], () => [
			[-inset, y0],
			[front, y0],
			[front, y1],
			[-inset, y1]
		]);
	}
	for (const { bay, group } of cells) buildCell(frame, bay, group);
}

/** Porous screen, or a loggia in every other field of the arched and ovoid topologies. */
function buildCell(frame: MasonryFrame, bay: BaySpan, group: StoreyGroup): void {
	const { context, topology, pier } = frame;
	const area = { width: bay.width, height: group.height };
	const room = triangleShare(frame, area) - (RESERVE[context.lod] * group.height) / STOREY;
	const field = {
		x0: bay.x0 + pier - 0.02,
		x1: bay.x1 - pier + 0.02,
		y0: group.y0,
		y1: group.y1 - BAND
	};
	const isOpen = (bay.index + group.index) % 2 === 0;
	if (isOpen && (topology === 'arch' || topology === 'ovoid')) {
		const loggia = buildEye(frame, field, topology, room);
		buildSill(frame, bay, group, loggia);
		return;
	}
	buildScreen(frame, field, bay, room);
	buildSill(frame, bay, group);
}

/** Builds a deep loggia in a masonry field and returns its opening. */
function buildEye(
	{ context, opaque, inset }: MasonryFrame,
	field: WallField,
	kind: OpeningKind,
	room: number
): Opening {
	const [width, height] = [field.x1 - field.x0, field.y1 - field.y0];
	const slender = kind === 'ovoid' ? 0.42 : 0.56;
	const half = Math.min(width * (0.46 - 0.12 * context.params.solid), height * slender);
	const y0 = field.y0 + Math.min(0.32, height * 0.13);
	const opening = { kind, x: (field.x0 + field.x1) / 2, half, y0, y1: field.y1 - 0.2 };
	const count =
		context.lod === 0 ? clamp(Math.floor(room / 7), 12, 28) : clamp(Math.floor(room / 4), 4, 14);
	buildLoggia(opaque, { field, opening, face: FACE, back: -inset, count });
	return opening;
}

/** Planter on the sill of a loggia, or in front of the band below a screen. */
function buildSill(
	frame: MasonryFrame,
	bay: BaySpan,
	{ index, y0 }: StoreyGroup,
	loggia?: Opening
): void {
	const { tier, opaque, pier } = frame;
	const { greenery } = frame.context.params;
	const share = greenery * (loggia ? 1 : 0.5);
	if (rollOf(tier, 'sill', `${bay.key}/${index}`) >= share) return;
	const detail = planterDetail(frame);
	if (loggia) {
		const foot = loggia.y0 + (loggia.kind === 'ovoid' ? 0.16 : 0) * (loggia.y1 - loggia.y0);
		const half = halfWidthAt(loggia, foot + 0.02) - 0.02;
		const columns = [loggia.x - half, loggia.x + half];
		const box = { columns, front: FACE + 0.16, back: FACE - 0.35, y0: foot, y1: foot + 0.3 };
		buildPlanterBox(opaque, { ...box, greenery }, detail);
		return;
	}
	if (index === 0) return;
	const columns = [bay.x0 + pier, bay.x1 - pier];
	const front = PIER_FACE + 0.38;
	const box = { columns, front, back: PIER_FACE + 0.05, y0: y0 - BAND + 0.02, y1: y0 + 0.02 };
	buildPlanterBox(opaque, { ...box, greenery: greenery * 0.6 }, detail);
}
