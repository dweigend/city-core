/** Crown above each tier: roof deck, mansard slope, gable ends and the open parapet. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import { mitreOffset } from '../../envelope/ring-mitre.ts';
import { sweepProfile } from '../facade/corner-profile.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face } from '../facade/surface-frame.ts';
import { PIER, railing } from './historic-balcony.ts';
import { gableEnd } from './historic-gable.ts';
import { mansardDressing, type Roof } from './historic-mansard.ts';
import { type HistoricParams, ramp } from './historic-params.ts';
import type { Wall, WallSite } from './historic-topology.ts';

/** Smallest pitched-roof weight that raises gables instead of a flat deck. */
const MIN_PITCH = 0.001;
/** Smallest mansard weight that sweeps the slope. */
const MIN_MANSARD = 0.0001;
/** Smallest parapet weight and height in meters. */
const MIN_PARAPET = 0.01;
const MIN_PARAPET_HEIGHT = 0.04;
/** Parapet height from which piers and railings replace the solid band, and pier pitch in meters. */
const PIER_PARAPET_HEIGHT = 0.18;
const PIER_PITCH = 1.82;

/**
 * Builds the crown of one wall and returns its dormer count. Party walls keep the deck, mansard
 * and plain gable silhouette (fire wall) but get no parapet, cresting or dormers.
 */
export function crown(site: WallSite): number {
	const { solid, wall, params } = site;
	const roof = roofShape(wall, params);
	const { base, eave, inset, pitch } = roof;
	const flat = pitch < MIN_PITCH || wall.scope.profile[0].ring.length !== 4;
	// Every edge bounds the deck, so edge 0 lays it even when that wall is a party wall.
	if (wall.scope.context.edgeIndex === 0 && flat) deck(site, eave, inset);
	if (roof.mansard > MIN_MANSARD) sweepProfile(solid, wall, Role.roof, [0, base, -inset, eave]);
	if (pitch >= MIN_PITCH) gableEnd(site, roof);
	if (wall.party || solid.lod === 2) return 0;
	if (roof.open > MIN_PARAPET) parapet(site, roof);
	return mansardDressing(site, roof);
}

/** Blends parapet, mansard and pitched roof along the gable coordinate. */
function roofShape(wall: Wall, params: Readonly<HistoricParams>): Roof {
	const gable = wall.crown ? params.gable : 0;
	const mansard = ramp(gable, 0.22, 0.45) * (1 - ramp(gable, 0.45, 0.72));
	return {
		base: wall.height,
		eave: wall.height + 2.38 * mansard,
		open: ramp(gable, 0, 0.22) * (1 - ramp(gable, 0.22, 0.45)),
		mansard,
		pitch: ramp(gable, 0.45, 0.72),
		inset: 0.98 * mansard
	};
}

/** Flat roof deck over the whole ring, inset by the mansard and triangulated in wall space. */
function deck({ solid, wall }: WallSite, y: number, inset: number): void {
	const { origin, u, w, profile } = wall.scope;
	const contour = profile[0].ring.map((_, i, ring) => {
		const [x, z] = mitreOffset(ring, i, -inset);
		const dx = x - origin[0];
		const dz = z - origin[2];
		return new Vector2(dx * u[0] + dz * u[2], dx * w[0] + dz * w[2]);
	});
	for (const [first, second, third] of ShapeUtils.triangulateShape(contour, [])) {
		const [start, middle, end] = [contour[first], contour[third], contour[second]];
		solid.quad(Role.roof, start.x, y, start.y, middle.x, y, middle.y, end.x, y, end.y);
	}
}

/** Solid band at low relief, otherwise brick piers with copings and railing fields between. */
function parapet({ solid, wall, params }: WallSite, { base, open }: Roof): void {
	const height = open * 0.76 * params.detailLevel;
	if (height < MIN_PARAPET_HEIGHT) return;
	const top = base + height;
	if (solid.lod || height < PIER_PARAPET_HEIGHT) {
		solid.panel(Role.trim, 0, wall.width, base, top, 0.03);
		return;
	}
	const count = Math.ceil(wall.width / PIER_PITCH);
	const pitch = wall.width / count;
	// Keep the entire pier in front of the receding mansard slope.
	for (let i = 0; i < count; i++) {
		const x = i * pitch;
		const [left, right] = [x + pitch * 0.26, x + pitch];
		solid.box(Role.accent, x, left, base, top, 0, 0.14, PIER);
		solid.box(Role.trim, x, left, top, base + height * 1.16, 0, 0.18, PIER | Face.top);
		solid.panel(Role.metal, left, right, top - 0.04, top, 0.07);
		const span = { left, right, bottom: base, height, depth: 0.07 };
		railing(solid, span, params.detailLevel, params.lattice);
	}
}
