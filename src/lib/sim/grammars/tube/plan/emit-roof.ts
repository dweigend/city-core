/** Parts of the roofscape: plant rooms, cowls, cranes and antenna masts. */

import type { TubeBrush } from '../core/tube-brush.ts';
import { mix } from '../core/vector-math.ts';
import { cowl } from '../kit/cowl-kit.ts';
import { antennaMast, davitCrane, gableMonitor, plantBox } from '../kit/roof-kit.ts';
import { ductPaint, PAINT, steelPaint, type TubePaint } from '../tube-paints.ts';
import { TUBE_COLOR } from '../tube-surfaces.ts';
import type { TubePart } from './part-budget.ts';
import { ramp, rollOf } from './part-ranks.ts';
import type { CowlBank } from './roof-cowls.ts';
import type { RoofRoom } from './roof-rooms.ts';
import { exhaustColor } from './service-network.ts';
import type { TierPlan } from './tube-plan.ts';
import { wallPart } from './wall-part.ts';

/** Slenderness and crown from which a deck carries antennas. */
const MAST = { slenderness: 1.8, crown: 0.6 } as const;
/** Relative heights, projection and thickness of the bands around corner boxes in meters. */
const BANDS = { levels: [0.2, 0.85], reach: 0.06, height: 0.1 } as const;

/** All parts on top of the roof. */
export function roofParts(plan: TierPlan): TubePart[] {
	const { tier, rooms, cowls } = plan;
	return [
		...rooms.map((room) => wallPart(plan, 'room', room, (brush) => drawRoom(brush, plan, room))),
		...cowls.map((bank) => {
			const paint = cowlPaint(plan, bank);
			return wallPart(plan, 'cowl', { key: bank.key, wall: bank.room.wall }, (brush) => {
				for (const base of bank.positions) cowl(brush, { ...bank, base, paint });
			});
		}),
		...rooms
			.filter(({ hasCrane }) => hasCrane)
			.map((room) => {
				const roll = rollOf(tier, 'crane', room.key);
				const host = { key: `crane/${room.key}`, wall: room.wall };
				return wallPart(plan, 'rigging', host, (brush) => drawCrane(brush, room, roll));
			}),
		...mastParts(plan)
	];
}

/** Two antennas on the main deck of a tower. */
function mastParts(plan: TierPlan): TubePart[] {
	const { rooms, axes, program } = plan;
	const room = rooms.find(({ isBox }) => !isBox);
	const isMasted = program.slenderness > MAST.slenderness && axes.crown > MAST.crown;
	if (!room || !isMasted) return [];
	const { key, wall, x0, z0, z1, y1, ridge } = room;
	// Behind the cowls on flat rooms, on the ridge of pitched ones.
	const z = ridge > y1 ? (z0 + z1) / 2 : z0 + 0.5;
	return [
		wallPart(plan, 'rigging', { key: `mast/${key}`, wall }, (brush) => {
			antennaMast(brush, [x0 + 0.8, ridge, z], 4 + axes.crown * 5);
			antennaMast(brush, [x0 + 1.6, ridge, z], 2.5 + axes.crown * 3);
		})
	];
}

function drawRoom(brush: TubeBrush, { axes, program }: TierPlan, room: RoofRoom): void {
	const isMetal = room.isBox || room.ridge > room.y1 || program.slenderness > MAST.slenderness;
	const paint = isMetal || axes.opacity < 0.02 ? PAINT.stainless : PAINT.skin;
	if (room.ridge > room.y1 + 0.05) {
		gableMonitor(brush, { ...room, paint });
		return;
	}
	plantBox(brush, room, paint);
	if (!room.isBox || brush.lod === 2) return;
	const { reach, height } = BANDS;
	const [x0, x1, z0, z1] = [room.x0 - reach, room.x1 + reach, room.z0 - reach, room.z1 + reach];
	for (const t of BANDS.levels) {
		const y = mix(room.y0, room.y1, t);
		brush.box(PAINT.hardware, { x0, x1, z0, z1, y0: y, y1: y + height });
	}
}

/** Slewing crane whose jib reaches over the facade. */
function drawCrane(brush: TubeBrush, { x0, x1, z0, z1, ridge }: RoofRoom, roll: number): void {
	davitCrane(brush, {
		base: [(x0 + x1) / 2, ridge, (z0 + z1) / 2],
		height: 1.7,
		reach: Math.min(8, Math.max(x1 - x0, z1 - z0) / 2 + 2.6),
		yaw: (Math.round(roll * 4) / 4) * Math.PI * 2 + 0.6,
		paint: steelPaint(TUBE_COLOR.blue)
	});
}

/** Trumpets match the plant room; periscopes take the color of gathered exhaust air. */
function cowlPaint({ tier, axes, accents }: TierPlan, { key, yaw }: CowlBank): TubePaint {
	if (yaw === undefined) return PAINT.skin;
	const isExhaust = rollOf(tier, 'cowl-paint', key) < ramp(axes.gather, 0.35, 0.65);
	return isExhaust ? ductPaint(exhaustColor(accents)) : PAINT.steel;
}
