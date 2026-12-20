/** Crown above each tier: roof deck, mansard slope, gable ends and the open parapet. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import { mitreOffset } from '../../envelope/ring-mitre.ts';
import { sweepProfile } from '../facade/corner-profile.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface } from '../facade/surface-frame.ts';
import { railing } from './historic-balcony.ts';
import { gableEnd } from './historic-gable.ts';
import { mansardDressing, type Roof } from './historic-mansard.ts';
import { type HistoricParams, ramp } from './historic-params.ts';
import type { Wall } from './historic-topology.ts';

/** Smallest pitched-roof weight that raises gables instead of a flat deck. */
const MIN_PITCH = 0.001;
/** Smallest mansard weight that sweeps the slope. */
const MIN_MANSARD = 0.0001;
/** Smallest parapet weight and height in meters. */
const MIN_PARAPET = 0.01;
const MIN_PARAPET_HEIGHT = 0.04;
/** Parapet height in meters from which piers and railings replace the solid band. */
const PIER_PARAPET_HEIGHT = 0.18;
/** Parapet pier pitch in meters. */
const PIER_PITCH = 1.82;
/** Pier faces without bottom; the coping adds its top. */
const PIER = Face.front | Face.left | Face.right | Face.back;
const COPING = PIER | Face.top;

/**
 * Builds the crown of one wall and returns its dormer count. Party walls keep the deck, mansard
 * and plain gable silhouette (fire wall) but get no parapet, cresting or dormers.
 *
 * @param surface - Opaque wall surface.
 * @param glass - Glazing surface of the same wall.
 * @param wall - Wall whose top receives the crown; only `wall.crown` walls get a roof form.
 * @param params - Validated coordinates.
 * @returns Number of dormer openings emitted.
 */
export function crown(
	surface: Surface,
	glass: Surface,
	wall: Wall,
	params: Readonly<HistoricParams>
): number {
	const roof = roofShape(wall, params);
	const { base, inset, pitch } = roof;
	const eave = base + roof.rise;
	const flat = pitch < MIN_PITCH || wall.scope.profile[0].ring.length !== 4;
	// Every edge bounds the deck, so edge 0 lays it even when that wall is a party wall.
	if (wall.scope.context.edgeIndex === 0 && flat) deck(surface, wall, eave, inset);
	if (roof.mansard > MIN_MANSARD) sweepProfile(surface, wall, Role.roof, [0, base, -inset, eave]);
	if (pitch >= MIN_PITCH) gableEnd(surface, wall, eave, params, inset, pitch);
	if (wall.party || surface.lod === 2) return 0;
	if (roof.open > MIN_PARAPET) parapet(surface, wall.width, base, roof.open, params);
	return mansardDressing(surface, glass, wall, roof, params);
}

/** Blends parapet, mansard and pitched roof along the gable coordinate. */
function roofShape(wall: Wall, params: Readonly<HistoricParams>): Roof {
	const gable = wall.crown ? params.gable : 0;
	const mansard = ramp(gable, 0.22, 0.45) * (1 - ramp(gable, 0.45, 0.72));
	return {
		base: wall.height,
		open: ramp(gable, 0, 0.22) * (1 - ramp(gable, 0.22, 0.45)),
		mansard,
		pitch: ramp(gable, 0.45, 0.72),
		inset: 0.98 * mansard,
		rise: 2.38 * mansard
	};
}

/** Flat roof deck over the whole ring, inset by the mansard and triangulated in wall space. */
function deck(surface: Surface, wall: Wall, y: number, inset: number): void {
	const { scope } = wall;
	const ring = scope.profile[0].ring;
	const contour = ring.map((_, i) => {
		const [x, z] = mitreOffset(ring, i, -inset);
		const dx = x - scope.origin[0];
		const dz = z - scope.origin[2];
		return new Vector2(dx * scope.u[0] + dz * scope.u[2], dx * scope.w[0] + dz * scope.w[2]);
	});
	for (const [first, second, third] of ShapeUtils.triangulateShape(contour, [])) {
		const [start, middle, end] = [contour[first], contour[third], contour[second]];
		surface.quad(Role.roof, start.x, y, start.y, middle.x, y, middle.y, end.x, y, end.y);
	}
}

/** Solid band at low relief, otherwise brick piers with copings and railing fields between. */
function parapet(
	surface: Surface,
	width: number,
	y: number,
	open: number,
	params: Readonly<HistoricParams>
): void {
	const height = open * 0.76 * params.detailLevel;
	if (height < MIN_PARAPET_HEIGHT) return;
	if (surface.lod || height < PIER_PARAPET_HEIGHT) {
		surface.panel(Role.trim, 0, width, y, y + height, 0.03);
		return;
	}
	const count = Math.ceil(width / PIER_PITCH);
	const pitch = width / count;
	const top = y + height;
	// Keep the entire pier in front of the receding mansard slope.
	for (let i = 0; i < count; i++) {
		const left = i * pitch;
		const edge = left + pitch * 0.26;
		const right = left + pitch;
		surface.box(Role.accent, left, edge, y, top, 0, 0.14, PIER);
		surface.box(Role.trim, left, edge, top, y + height * 1.16, 0, 0.18, COPING);
		surface.panel(Role.metal, edge, right, top - 0.04, top, 0.07);
		railing(
			surface,
			{ left: edge, right, bottom: y, height, depth: 0.07 },
			params.detailLevel,
			params.lattice
		);
	}
}
