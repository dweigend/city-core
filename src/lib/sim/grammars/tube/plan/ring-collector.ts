/** Ring collector of lofted tiers: rising air meets above the last storey and enters the crown. */

import type { Vec3 } from '../../../ports.ts';
import { loftScale, loftStretch } from '../core/loft-map.ts';
import { fieldDistance } from '../core/roof-field.ts';
import type { Point, TubeTier, TubeWall } from '../core/tube-types.ts';
import { mitredEnd, toTier } from '../core/wall-frame.ts';
import type { RoofRoom } from './roof-rooms.ts';
import type { Capsule } from './solid-clearance.ts';
import type { SpaceReservations } from './space-reservations.ts';

/** Closed ring in front of the head of all walls. */
export interface CollectorRing {
	/** Tier-local height of the axis in meters. */
	readonly y: number;
	/** Distance of the axis from the wall in meters. */
	readonly z: number;
	/** Planned radius; the profile narrows it like all ducts. */
	readonly radius: number;
	/** Closed axis on the reference prism in tier space. */
	readonly path: readonly Vec3[];
}

/** Short duct from the collector into the plant or the edge of the roof. */
export interface CollectorFeeder {
	/** Wall of the narrow top ring. */
	readonly wall: TubeWall;
	readonly path: readonly Point[];
	/** Radius in true meters. */
	readonly radius: number;
}

/** Group that trunks join. */
export const COLLECTOR = 'collector';
/** Gap between the last storey and the ring in meters. */
const GAP = 0.12;
const MAX_FEEDERS = 4;
/** Depth to which feeders enter a room or the edge of the roof in meters. */
const PLUG = 0.12;

/** Claims the ring; `undefined` on upright and covered tiers or when something blocks it. */
export function planCollector(
	{ loft, isCovered, walls, height }: TubeTier,
	{ z, limit: radius }: { readonly z: number; readonly limit: number },
	reservations: SpaceReservations
): CollectorRing | undefined {
	if (!loft || isCovered) return undefined;
	const y = height + GAP + radius;
	const middle = toTier(walls[0], [walls[0].width / 2, y, z]);
	const corners = walls.map((wall) => toTier(wall, [mitredEnd(wall, 'end', z), y, z]));
	const path = [middle, ...corners, middle];
	const capsules = path.slice(1).map((to, i): Capsule => ({ from: path[i], to, radius }));
	return reservations.claim({ group: COLLECTOR, capsules }) ? { y, z, radius, path } : undefined;
}

/** Connects the ring with plant rooms where they face it, and with the roof edge elsewhere. */
export function planFeeders(
	{ roof, walls, height }: TubeTier,
	{ y, z, radius: ringRadius }: CollectorRing,
	rooms: readonly RoofRoom[],
	reservations: SpaceReservations
): CollectorFeeder[] {
	if (!roof) return [];
	const count = Math.min(MAX_FEEDERS, roof.walls.length);
	return Array.from({ length: count }, (_, i): CollectorFeeder => {
		const index = Math.floor((i * roof.walls.length) / count);
		const [wall, host] = [roof.walls[index], walls[index]];
		const x = wall.width / 2;
		const radius = ringRadius * loftScale(host, [host.width / 2, y, z]) * 0.85;
		const plugs = y - radius < roof.height ? [] : plugsOf(rooms, wall, x, y + radius);
		const plug = plugs.find(({ depth, room }) => {
			const [from, to] = [toTier(wall, [x, y, 0]), toTier(wall, [x, y, -depth])];
			const capsules = [{ from, to, radius }];
			return reservations.claim({ group: `feeder/${i}`, capsules, joins: [room] });
		});
		const start: Point = [x, y, z * loftStretch(host, height)];
		return { wall, radius, path: [start, [x, y, -(plug?.depth ?? PLUG)]] };
	});
}

/** Depths at which a feeder below `top` enters a room, closest room first. */
function plugsOf(rooms: readonly RoofRoom[], wall: TubeWall, x: number, top: number) {
	return rooms
		.flatMap((room) => {
			const distance = fieldDistance(room, wall, x);
			if (distance === undefined || top > room.y1) return [];
			return [{ depth: distance + PLUG, room: room.key }];
		})
		.toSorted((a, b) => a.depth - b.depth);
}
