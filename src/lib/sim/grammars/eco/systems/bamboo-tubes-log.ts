/** Woven tube that spans along the wall between forward barrels, with pill-shaped slot windows. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, type Point2, trace } from '../core/eco-curve.ts';
import { clamp } from '../core/eco-layout.ts';
import { buildFacet } from '../core/eco-member.ts';
import type { Vertex } from '../core/eco-polygon.ts';
import type { OrganicSurface, WallSurfaces } from '../core/eco-surface.ts';
import { chordAt, squared } from './bamboo-tubes-barrel.ts';

/** End of a spanning tube. */
export interface LogEnd {
	readonly x: number;
	/** Whether the end is cut to the round wall of a forward barrel centered at `x`. */
	readonly isSaddle: boolean;
}

/** Spanning tube in meters. */
export interface LogSpec {
	readonly start: LogEnd;
	readonly end: LogEnd;
	/** Axis in the wall section. */
	readonly y: number;
	readonly z: number;
	readonly radius: number;
	/** Radius of the cut into a forward barrel. */
	readonly cut: number;
	/** Plane of the thermal wall that covers the open back. */
	readonly back: number;
	readonly segments: number;
}

/** Slot window in the front of a spanning tube. */
export interface SlotSpec {
	readonly x: number;
	readonly y: number;
	/** Foremost line of the tube and its radius. */
	readonly face: number;
	readonly radius: number;
	readonly drift: number;
}

const SLOT_HALF = 0.19;
const SLOT_RISE = 0.66;
/** Projection of the slot frame and setback of its pane. */
const COLLAR = 0.09;
const PANE = 0.01;
/** Corners of the slot outline; the end arcs take one half each. */
const SLOT_CORNERS = 8;

/** Builds the visible front of a tube; its saddles end inside the walls of the forward barrels. */
export function buildLog(surface: OrganicSurface, spec: LogSpec): void {
	const { start, end, y, z, radius, cut, back, segments } = spec;
	const { wall } = surface;
	const sweep = Math.acos(clamp((back - z) / radius, -1, 1));
	const corner = ({ x, isSaddle }: LogEnd, angle: number, side: number): Vertex => {
		const [ny, nz] = [Math.sin(angle), Math.cos(angle)];
		const [py, pz] = [y + radius * ny, z + radius * nz];
		const place: Point = [x + side * chordAt(cut, [py, y]), py, pz];
		const [px] = isSaddle ? squared(wall, place) : [x];
		return [px, py, pz, 0, ny, nz, px, angle * radius];
	};
	const angles = trace(segments, (t) => sweep * (2 * t - 1));
	for (let i = 0; i < segments; i++) {
		const [low, high] = [angles[i], angles[i + 1]];
		surface.patch(MaterialRole.timber, [
			corner(start, low, 1),
			corner(end, low, -1),
			corner(end, high, -1),
			corner(start, high, 1)
		]);
	}
	for (const { isSaddle, x } of [start, end]) {
		const isJoined = x <= 0 ? wall.joints.start : wall.joints.end;
		if (!isSaddle && !isJoined) buildLid(surface, spec, x);
	}
}

/** Closes a tube at a free wall end. */
function buildLid(surface: OrganicSurface, { y, z, radius, back }: LogSpec, x: number): void {
	const outline = [-1, -0.5, 0, 0.5, 1].map((side): Point => {
		return [x, y + side * radius, Math.max(back, z + chordAt(radius, [side * radius, 0]))];
	});
	const closed: Point[] = [...outline, [x, y + radius, back], [x, y - radius, back]];
	buildFacet(surface, MaterialRole.timber, x <= 0 ? closed : closed.toReversed());
}

/** Builds a pill-shaped window with a tapered collar, or its pane alone at LOD 1. */
export function buildSlot({ opaque, glass }: WallSurfaces, spec: SlotSpec): void {
	const { x, y, face, radius, drift } = spec;
	const { wall } = opaque;
	glass.paint(drift, 0.2, 0.75);
	if (opaque.lod > 0) {
		const z = face + 0.02;
		const corner = (dx: number, dy: number) => squared(wall, [x + dx, y + dy, z]);
		const [half, rise] = [SLOT_HALF + 0.05, SLOT_RISE * 0.9];
		const pane = [
			corner(-half, -rise),
			corner(half, -rise),
			corner(half, rise),
			corner(-half, rise)
		];
		buildFacet(glass, MaterialRole.glass, pane);
		return;
	}
	const ring = (grow: number, z: number): Point[] => {
		return pill(grow).map(([dx, dy]) => squared(wall, [x + dx, y + dy, z]));
	};
	// The collar starts inside the tube, even where its surface has curved away.
	const root = face - radius + chordAt(radius, [SLOT_RISE + 0.1, 0]) - 0.06;
	const edge = ring(0, face + COLLAR);
	opaque.paint(0.72, 0.1, 0.95);
	opaque.loft(MaterialRole.timber, [ring(0.08, root), edge], true);
	opaque.paint(0.3, 0.1, 0.6);
	const pane = ring(0, face + PANE);
	opaque.loft(MaterialRole.timber, [edge, pane], true);
	buildFacet(glass, MaterialRole.glass, pane.slice(1));
}

/** Closed counterclockwise outline of two half circles, widened by `grow`. */
function pill(grow: number): Point2[] {
	const half = SLOT_HALF + grow;
	const step = Math.PI / (SLOT_CORNERS / 2 - 1);
	const points = Array.from({ length: SLOT_CORNERS }, (_, i): Point2 => {
		const isTop = i >= SLOT_CORNERS / 2;
		const angle = (isTop ? i - 1 : i) * step - Math.PI;
		const center = (isTop ? 1 : -1) * (SLOT_RISE - SLOT_HALF);
		return [half * Math.cos(angle), center + half * Math.sin(angle)];
	});
	return [...points, points[0]];
}
