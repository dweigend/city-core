/** Cuts opening outlines into wall courses and fills them with recessed opaque or clear panes. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { type GlassNormal, opposite, recessFraction } from './industrial-courses.ts';
import { PAINTS, PANE_CODES, type Paint, Pane } from './industrial-mesh.ts';
import { convertSlant, type OpeningPlan, paneHalfWidth } from './industrial-opening-plan.ts';
import { edgeWidth, range } from './industrial-topology.ts';

/** One horizontal cut of a pane with its face and recess vertices at the left and right jamb. */
type PaneCut = ReturnType<typeof paneCut>;

/** Cuts per semicircle and LOD. Even counts retain both poles and the exact widest section. */
const CURVE_STEPS = [16, 6, 6] as const;
/** Highest sill, as a storey fraction, that is filled down to the floor by a dark spandrel. */
const MAX_SPANDREL = 0.2;

/** Emits a cutout with reveal and pane. A `joined` row mirrors its walls across bay boundaries. */
export function emitOpening(plan: OpeningPlan, joined: boolean): void {
	const { course, fill, bay } = plan;
	const { opaque, glass, lod } = course.site.build;
	const infill = fill === 'glass' && isClear(plan) ? glass : opaque;
	if (!joined || bay === 0) emitEnds(plan, joined);
	const smooth = course.glassNormals();
	const cuts = cutSlants(plan, CURVE_STEPS[lod]).map((t) => paneCut(plan, t, smooth));
	const paint = panePaint(plan);
	for (const [i, upper] of cuts.slice(1).entries()) {
		emitSides(plan, cuts[i], upper, joined);
		emitReveals(plan, cuts[i], upper);
		const [a, b, d, c] = [...cuts[i].jambs, ...upper.jambs].map(({ pane }) => pane);
		infill.quad([a, b, c, d], course.outward, paint);
	}
	// A ground gate stands on the ground plane, which already closes its reveal.
	if (fill !== 'door' || !course.ground) emitSill(plan, cuts[0], [0, 1, 0]);
	emitSill(plan, cuts[cuts.length - 1], [0, -1, 0]);
}

/** Whether the authored glass option opens this pane to the interior. */
function isClear({ course }: OpeningPlan): boolean {
	const { glass, zoning } = course.site.params;
	const accented = course.ground || (zoning === 'attic-crown' && course.isAttic);
	return glass === 'transparent' || (glass === 'mixed' && accented);
}

/** Wall below and above the opening. Low sills sit on a dark spandrel. */
function emitEnds({ course, bay, bottom, top, fill }: OpeningPlan, joined: boolean): void {
	const { cladding, bays } = course;
	const lateral = [bay / bays, joined ? 1 : (bay + 1) / bays] as const;
	const dark = fill !== 'door' && cladding === PAINTS.wall && bottom < MAX_SPANDREL;
	course.strip(lateral, [0, bottom], dark ? PAINTS.spandrel : cladding);
	course.strip(lateral, [top, 1], cladding);
}

/** Slants at every fold plus angle-uniform cuts around round and arched heads. */
function cutSlants(plan: OpeningPlan, steps: number): number[] {
	const { course, bottom, top, slant, shape, width, height } = plan;
	const folds = course.sections(bottom, top).map((v) => convertSlant(slant, v, 'v'));
	const radius = width / 2;
	const quarter = Math.ceil(steps / 2);
	const { PI } = Math;
	const curves = {
		rect: [],
		round: range(steps - 1).map((i) => radius * (1 - Math.cos(((i + 1) * PI) / steps))),
		arch: range(quarter).map((i) => height - radius + radius * Math.sin((i * PI) / 2 / quarter))
	};
	return [...new Set([...folds, ...curves[shape]])].sort((a, b) => a - b);
}

/** Samples both jambs once, shared by the bands above and below this cut. */
function paneCut(plan: OpeningPlan, t: number, smooth?: GlassNormal) {
	const { course, center, depth } = plan;
	const v = convertSlant(plan.slant, t, 't');
	const half = paneHalfWidth(plan, t);
	const ring = course.ring(v);
	const width = edgeWidth(ring, course.edge);
	const jambs = [-half, half].map((offset) => {
		const face = (center * width + offset) / Math.max(width, 1e-6);
		const u = recessFraction(ring, course.edge, center * width + offset, depth);
		const uv = [0.5 + offset / plan.width, t / plan.height] as const;
		const pane = { ...course.vertex(u, v, depth, uv), normal: smooth?.(u, v) };
		return { face, u, pane, solid: course.vertex(face, v) };
	});
	return { v, t, half, jambs };
}

/** Wall beside the opening, up to the mirrored neighbor in a joined row. */
function emitSides({ course, bay }: OpeningPlan, lower: PaneCut, upper: PaneCut, joined: boolean) {
	const { bays, cladding } = course;
	const [left, right] = [bay / bays, (bay + 1) / bays];
	const start = ({ v, jambs: [{ face }] }: PaneCut) =>
		[joined && left > 0 ? 2 * left - face : left, face, v] as const;
	course.panel(start(lower), start(upper), cladding);
	if (joined && right < 1) return;
	const end = ({ v, jambs }: PaneCut) => [jambs[1].face, right, v] as const;
	course.panel(end(lower), end(upper), cladding);
}

/** Reveal normals belong to one band only. A fold can change the slope at a shared cut. */
function emitReveals(plan: OpeningPlan, lower: PaneCut, upper: PaneCut): void {
	const { course, center } = plan;
	const at = (v: number) => new Vector3(...course.vertex(center, v).position);
	const up = at(upper.v).sub(at(lower.v)).normalize();
	const tangent: Vec3 = [course.outward[2], 0, -course.outward[0]];
	for (const side of [0, 1] as const) {
		const [[a, b], [c, d]] = [lower, upper].map((cut) => {
			const normal = revealNormal(plan, cut, side, up);
			const { solid, pane } = cut.jambs[side];
			return [solid, pane].map((vertex) => ({ ...vertex, normal }));
		});
		const outward = side ? opposite(tangent) : tangent;
		const corners = side ? ([a, c, d, b] as const) : ([a, b, d, c] as const);
		course.site.build.opaque.quad(corners, outward, PAINTS.trim);
	}
}

/** Smooth reveal normal pointing from the cut edge toward the pane's circle or jamb center. */
function revealNormal(plan: OpeningPlan, cut: PaneCut, side: 0 | 1, up: Vector3): Vec3 {
	const { shape, width, height, course } = plan;
	const radius = width / 2;
	const center = shape === 'round' ? radius : height - radius;
	const curved = shape === 'round' || (shape === 'arch' && cut.t > center);
	const across = (side ? -1 : 1) * (curved ? cut.half : radius);
	const [x, , z] = course.outward;
	const normal = new Vector3(z, 0, -x).multiplyScalar(across);
	return normal
		.addScaledVector(up, curved ? center - cut.t : 0)
		.normalize()
		.toArray();
}

function panePaint({ fill, shape, width, height, room }: OpeningPlan): Paint {
	if (fill === 'door') return [Role.door, width, height, Pane.door];
	if (fill === 'louver') return PAINTS.louver;
	return [Role.glass, width, height, Pane[shape] + room * PANE_CODES];
}

function emitSill({ course, depth }: OpeningPlan, { v, half, jambs }: PaneCut, normal: Vec3): void {
	if (half <= 1e-6) return;
	const [left, right] = jambs;
	const inner = [right, left].map(({ u }) => course.vertex(u, v, depth));
	const corners = [left.solid, right.solid, inner[0], inner[1]] as const;
	course.site.build.opaque.quad(corners, normal, PAINTS.trim);
}
