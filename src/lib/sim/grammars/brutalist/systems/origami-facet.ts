/** Seats a floor-aligned window in one flat triangle of a buckled drum. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { aperturePane, type PanelPoint, writeAperturePanel } from '../core/aperture-panel.ts';
import type { SurfacePoint } from '../core/brutalist-frame.ts';
import type { BrutalistStreams, SurfaceStyle } from '../core/brutalist-writer.ts';
import type { DrumFrame } from '../core/drum-shell.ts';

/** Horizontal recess of the glass in meters. */
const RECESS = 0.32;
const GLASS_AO = 0.14;

/** Glazing shared by all facets of one drum. */
export interface FacetGlazing {
	readonly glass: SurfaceStyle;
	/** Open share of a glazed facet. */
	readonly open: number;
	/** Mullion spacing from the middle of the facet in meters. */
	readonly mullion: number;
	readonly detail: 0 | 1 | 2;
	/** Storey height and the elevation of one storey line above the foundation, in meters. */
	readonly floor: number;
	readonly datum: number;
}

/** Writes a triangle that stands on a level edge, given from the lower left counterclockwise. */
export function writeFacetWindow(
	streams: BrutalistStreams,
	frame: DrumFrame,
	facet: readonly [SurfacePoint, SurfacePoint, SurfacePoint],
	{ glass, open, mullion, detail, floor, datum }: FacetGlazing
): void {
	const [start, end, apex] = facet;
	const middle = start.point.clone().add(end.point).divideScalar(2);
	const along = end.point.clone().sub(start.point);
	const half = along.length() / 2;
	along.normalize();
	const inward = frame.circle.center.clone().sub(middle).setY(0).normalize();
	const foot = middle.y - frame.origin.y;
	const rise = apex.point.y - middle.y;
	const slope = apex.point.clone().sub(middle).divideScalar(rise);
	// Chart y is the elevation, so that slab bands stay level on the leaning facet.
	const point: PanelPoint = ({ x, y }: Vector2, depth: number) => ({
		point: middle
			.clone()
			.addScaledVector(along, x)
			.addScaledVector(slope, y - foot)
			.addScaledVector(inward, depth),
		u: (start.u + end.u) / 2 + x,
		ao: depth ? GLASS_AO : 0
	});
	const center = new Vector2(0, foot + rise / 3);
	const rim = [new Vector2(-half, foot), new Vector2(half, foot), new Vector2(0, foot + rise)].map(
		(corner) => corner.sub(center).multiplyScalar(Math.sqrt(open)).add(center)
	);
	const pane = aperturePane(rim, { depth: RECESS, detail, floor, datum, stride: 1, mullion });
	writeAperturePanel(streams, [...facet], [pane], point, { depth: RECESS, glass }, false);
}
