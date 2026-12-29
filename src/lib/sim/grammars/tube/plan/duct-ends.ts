/** Ways of a trunk out of its lane: into the ground, a plant room, the roof or an inner shaft. */

import { clamp } from '../../facade/storey-bays.ts';
import { fieldDistance } from '../core/roof-field.ts';
import { PARAPET } from '../core/tier-shell.ts';
import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { roofDepth } from '../core/wall-rays.ts';
import type { DuctEnd } from './duct-geometry.ts';
import { rollOf } from './part-ranks.ts';
import { COLLECTOR, type CollectorRing } from './ring-collector.ts';
import type { RoofRoom } from './roof-rooms.ts';
import { hasInnerPlant } from './space-program.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Trunk in front of the wall behind its last node. */
export interface TrunkHead {
	/** Stable name of the network. */
	readonly key: string;
	readonly wall: TubeWall;
	readonly x: number;
	/** Height of the last node in tier-local meters. */
	readonly y: number;
	readonly radius: number;
	/** Half the width of all parallel tubes in meters. */
	readonly half: number;
}

/** Heights at which roof crossings may pass over each other, and the gap between them in meters. */
const CROSSINGS = 3;
const CROSSING_GAP = 0.15;
/** Height of a mitred hairpin above the roof without and with a full crown, in meters. */
const HAIRPIN = [1.8, 3.4] as const;
/** Shallowest roof that receives ducts in meters. */
const MIN_ROOF = 4;
/** Depth to which a duct enters a plant room in meters. */
const PLUG = 0.12;
/** Largest skew between a trunk and the wall of its plant room in meters. */
const MAX_SKEW = 0.08;

/** Ground connection, or an elbow into the wall above a lower tier. */
export function groundEnd({ isGround, facadeY0 }: TubeTier, { radius, y }: TrunkHead): DuctEnd {
	if (isGround) return { kind: 'ground', y: 0, tail: [] };
	return shaftEnd(Math.min(y - radius, facadeY0 + radius * 1.6));
}

/** Ends of a rising trunk in order of preference; the inner shaft always comes last. */
export function risingEnds(
	tier: TubeTier,
	axes: TubeAxes,
	rooms: readonly RoofRoom[],
	head: TrunkHead,
	collector?: CollectorRing
): DuctEnd[] {
	const { radius, wall, x, y, half } = head;
	const shaft = shaftEnd(Math.max(y + radius * 1.2, tier.height - radius * 1.8));
	if (collector) return [{ kind: 'collector', y: collector.y, tail: [], joins: COLLECTOR }, shaft];
	const depth = Math.min(...[-half, 0, half].map((dx) => roofDepth(tier, wall, x + dx)));
	const isClosed = tier.loft || tier.isCovered || hasInnerPlant(axes) || depth < MIN_ROOF;
	return isClosed ? [shaft] : [...roofEnds(tier, axes, rooms, head, depth), shaft];
}

/** Ends over an open roof; `fold` turns plugged crossings into mitred hairpins. */
function roofEnds(
	tier: TubeTier,
	{ fold, crown }: TubeAxes,
	rooms: readonly RoofRoom[],
	head: TrunkHead,
	depth: number
): DuctEnd[] {
	const { height } = tier;
	const { radius } = head;
	const levels = Array.from({ length: CROSSINGS }, (_, k) => {
		return height + PARAPET + radius + CROSSING_GAP + k * (radius * 2 + CROSSING_GAP);
	});
	const plugs = plugEnds(rooms, head, levels);
	const drop = (kind: 'roof' | 'hairpin', y: number, reach: number): DuctEnd => ({
		kind,
		y,
		tail: [
			[y, -reach],
			[height, -reach]
		]
	});
	const roofs = levels.map((y) => drop('roof', y, clamp(depth * 0.2, 1.4, 2.4)));
	const rise = height + mix(...HAIRPIN, crown);
	const reach = clamp(depth * 0.2, 1.6, 3);
	const hairpin = drop('hairpin', rise, reach);
	if (rollOf(tier, 'hairpin', head.key) >= fold) return [...plugs, ...roofs, hairpin];
	// A plant room close to the edge leaves room for a tight one only.
	const tight = drop('hairpin', rise, Math.min(reach, Math.max(1, radius * 2.4)));
	return [hairpin, tight, ...plugs, ...roofs];
}

/** Straight crossings into every plant room whose wall faces the trunk. */
function plugEnds(
	rooms: readonly RoofRoom[],
	{ wall, x, half, radius }: TrunkHead,
	levels: readonly number[]
): DuctEnd[] {
	return rooms.flatMap((room): DuctEnd[] => {
		const left = fieldDistance(room, wall, x - half) ?? Infinity;
		const right = fieldDistance(room, wall, x + half) ?? Infinity;
		if (!Number.isFinite(left + right) || Math.abs(left - right) > MAX_SKEW) return [];
		if (left < radius * 2) return [];
		const reach = Math.max(left, right) + PLUG;
		return levels
			.filter((y) => y + radius < room.y1)
			.map((y) => ({ kind: 'plant', y, tail: [[y, -reach]], joins: room.key }));
	});
}

function shaftEnd(y: number): DuctEnd {
	return { kind: 'shaft', y, tail: [[y, 0]] };
}
