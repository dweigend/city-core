/** Seats a perforated concrete panel against its recessed, floor-aligned glazing. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import type { Vector3 } from 'three/src/math/Vector3.js';
import { MaterialRole } from '../../facade/facade-types.ts';
import { type AperturePane, bevelDepth } from './aperture-pane.ts';
import type { SurfacePoint } from './brutalist-frame.ts';
import { ARRIS, patch, WALL } from './brutalist-patch.ts';
import type { BrutalistStreams, BrutalistWriter, SurfaceStyle } from './brutalist-writer.ts';
import { apertureCavity, cavity, rimDistance } from './glazing-seat.ts';

const QUAD = [
	[0, 1, 2],
	[0, 2, 3]
] as const;

/** Metric chart projection at the front or glass setback in meters. */
export type PanelPoint = (point: Vector2, depth: number) => SurfacePoint;

/** Shared depth and materials of the apertures in one panel. */
interface PanelFinish {
	readonly depth: number;
	readonly glass: SurfaceStyle;
	/** Front face; plain concrete keeps the distant shader from drawing bays over the apertures. */
	readonly front?: SurfaceStyle;
	/** Further holes in the front, which the caller closes. */
	readonly voids?: readonly (readonly SurfacePoint[])[];
}

/** Writes one facade facet with the pane boundaries shared by glass and concrete. */
export function writeAperturePanel(
	streams: BrutalistStreams,
	outer: SurfacePoint[],
	panes: readonly AperturePane[],
	point: PanelPoint,
	{ depth, glass, front = WALL, voids = [] }: PanelFinish,
	distant: boolean
): void {
	const normal = revealNormal(outer[0], outer[1], outer[outer.length - 1]);
	const holes = panes.map(({ rim }) => rim.map((station) => point(station, 0)));
	patch(streams.opaque, outer, [...holes, ...voids], normal, front, 0.000002);
	for (const [i, pane] of panes.entries()) {
		const mouth = pane.hood ? writeHood(streams.opaque, holes[i], pane.hood, point) : holes[i];
		const seated = shaded(point, rimDistance(mouth), pane.hood?.height);
		writeReveal(streams.opaque, mouth, pane, seated, depth);
		for (const { ring, style, triangles = fan(ring.length) } of pane.tiles) {
			const back = ring.map((station) => seated(station, depth));
			const target = style.role === MaterialRole.glass && !distant ? streams.glass : streams.opaque;
			target.face(back, triangles, normal, target === streams.glass ? glass : style);
		}
	}
}

/** Raises the facets of a hood from the rim of its hole to the crest, which it returns. */
function writeHood(
	opaque: BrutalistWriter,
	rim: readonly SurfacePoint[],
	{ ring, rises, height }: NonNullable<AperturePane['hood']>,
	point: PanelPoint
): SurfacePoint[] {
	const crest = ring.map((station, i) => point(station, -rises[i]));
	// The hood across the joint darkens the foot of every facet.
	const ao = cavity(rimDistance(rim) / 2, height);
	const foot = rim.map((station) => ({ ...station, ao: combineOcclusion(station.ao, ao) }));
	for (const [i, from] of foot.entries()) {
		const j = (i + 1) % foot.length;
		opaque.ruled([from, foot[j], crest[j], crest[i]], WALL);
	}
	return crest;
}

/** Darkens a reveal with its depth in meters behind the crest, preserving any inherited shade. */
function shaded(point: PanelPoint, distance: number, crest = 0): PanelPoint {
	return (station, depth) => {
		const sample = point(station, depth);
		const local = apertureCavity(distance, depth + crest);
		return { ...sample, ao: combineOcclusion(sample.ao, local) };
	};
}

function combineOcclusion(inherited = 0, local = 0): number {
	return 1 - (1 - inherited) * (1 - local);
}

function writeReveal(
	opaque: BrutalistWriter,
	front: SurfacePoint[],
	{ seat, back: ring, cuts, bevel, hood }: AperturePane,
	point: PanelPoint,
	depth: number
): void {
	const arris = bevelDepth(depth);
	const throat = bevel
		? seat.map((station, i) => point(station, arris - (hood?.rises[i] ?? 0)))
		: front;
	const back = ring.map((station) => point(station, depth));
	for (const [i, from] of throat.entries()) {
		const j = (i + 1) % throat.length;
		if (bevel && hood) opaque.ruled([front[i], front[j], throat[j], from], ARRIS);
		else if (bevel) opaque.strip([front[i], front[j], throat[j], from], ARRIS);
		const edge = cuts[i].map((station) => point(station, depth)).reverse();
		const boundary = [from, throat[j], back[j], ...edge, back[i]];
		opaque.face(boundary, fan(boundary.length), revealNormal(from, throat[j], back[i]), WALL);
	}
}

function revealNormal(from: SurfacePoint, next: SurfacePoint, back: SurfacePoint): Vector3 {
	return next.point.clone().sub(from.point).cross(back.point.clone().sub(from.point)).normalize();
}

function fan(length: number): readonly (readonly number[])[] {
	if (length === 4) return QUAD;
	return Array.from({ length: length - 2 }, (_, i) => [0, i + 1, i + 2]);
}
