/** Inscribes a regular polygon in a drum and closes the segments between its sides and the circle. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { type SurfacePoint, type WallFrame, wallPoint } from './brutalist-frame.ts';
import { DOWN, UP, WALL } from './brutalist-patch.ts';
import type { BrutalistWriter } from './brutalist-writer.ts';
import type { DrumFrame } from './drum-shell.ts';

/** Returns one straight wall per polygon side; every corner lies on the circle. */
export function drumChords(drum: DrumFrame, sides: number): WallFrame[] {
	const { radius } = drum.circle;
	const angle = (2 * Math.PI) / sides;
	const turn = { sin: Math.sin(angle), cos: Math.cos(angle) };
	const apothem = radius * Math.cos(angle / 2);
	return Array.from({ length: sides }, (_, side): WallFrame => {
		const from = circleStation(drum, side, sides, 0).point;
		const to = circleStation(drum, side + 1, sides, 0).point;
		const along = to.clone().sub(from).normalize();
		return {
			key: `${drum.key}/${side}`,
			origin: from,
			along,
			normal: new Vector3(-along.z, 0, along.x),
			width: from.distanceTo(to),
			reach: apothem,
			clearance: apothem,
			party: false,
			start: turn,
			end: turn
		};
	});
}

/** Station on the circle; one beyond the seam keeps its running finish coordinate. */
export function circleStation(
	drum: DrumFrame,
	station: number,
	count: number,
	y: number
): SurfacePoint {
	const { point } = wallPoint(drum, (drum.width * (station % count)) / count, y);
	return { point, u: (drum.width * station) / count };
}

/** Closed row of `count` stations on the circle, including the duplicated seam station. */
export function circleRow(drum: DrumFrame, count: number, y: number, inset = 0): SurfacePoint[] {
	return Array.from({ length: count + 1 }, (_, i) =>
		wallPoint(drum, (drum.width * i) / count, y, inset)
	);
}

/** Closes the level segment between one polygon side of `span` stations and the circle. */
export function circleSegment(
	writer: BrutalistWriter,
	drum: DrumFrame,
	{ first, span, count }: { readonly first: number; readonly span: number; readonly count: number },
	y: number,
	upward: boolean
): void {
	const arc = Array.from({ length: span + 1 }, (_, i) => circleStation(drum, first + i, count, y));
	const fan = arc.slice(2).map((_, i) => (upward ? [0, i + 1, i + 2] : [0, i + 2, i + 1]));
	writer.face(arc, fan, upward ? UP : DOWN, WALL);
}

/** Moves a drum chart to a smaller radius, so that its stations stay metric. */
export function insetDrum(drum: DrumFrame, inset: number): DrumFrame {
	const radius = drum.circle.radius - inset;
	return {
		...drum,
		width: 2 * Math.PI * radius,
		reach: radius,
		clearance: radius,
		circle: { ...drum.circle, radius }
	};
}
