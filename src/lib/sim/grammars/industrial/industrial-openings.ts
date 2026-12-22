/** Cuts opening outlines into wall courses and fills them with recessed opaque or clear panes. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Ring } from '../../grid/planar-geometry.ts';
import type { Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { type GlassNormal, recessFraction } from './industrial-courses.ts';
import { PAINTS, PANE_CODES, type Paint, Pane, type Vertex } from './industrial-mesh.ts';
import { type OpeningPlan, paneHalfWidth, slantAt, slantToV } from './industrial-opening-plan.ts';
import { edgeWidth, type Range } from './industrial-topology.ts';

/** One side of a pane: its edge fractions and its vertices on the face and in the recess. */
interface Jamb extends Readonly<Record<'face' | 'u', number>> {
	readonly solid: Vertex;
	readonly pane: Vertex;
}

/** One horizontal cut of a pane at course fraction `v`, metric slant `t` and half-width `half`. */
interface PaneCut extends Readonly<Record<'v' | 't' | 'half', number>> {
	readonly left: Jamb;
	readonly right: Jamb;
}

type Side = -1 | 1;

/** Cuts per semicircle and LOD. Even counts retain both poles and the exact widest section. */
const CURVE_STEPS = [16, 6, 6] as const;
/** Highest sill, as a storey fraction, that is filled down to the floor by a dark spandrel. */
const MAX_SPANDREL = 0.2;

/** Emits a cutout with reveal and pane. A `joined` row mirrors its walls across bay boundaries. */
export function emitOpening(plan: OpeningPlan, joined: boolean, smooth?: GlassNormal): void {
	const { course, fill, bay } = plan;
	const { opaque, glass, lod } = course.site.build;
	const infill = fill === 'glass' && isClear(plan) ? glass : opaque;
	if (!joined || bay === 0) emitEnds(plan, joined);
	const slants = cutSlants(plan, CURVE_STEPS[lod]);
	const paint = panePaint(plan);
	const lowest = paneCut(plan, slants[0], smooth);
	let lower = lowest;
	for (let i = 1; i < slants.length; i++) {
		const upper = paneCut(plan, slants[i], smooth);
		emitSides(plan, lower, upper, joined);
		emitReveals(plan, lower, upper);
		const pane = [lower.left.pane, lower.right.pane, upper.right.pane, upper.left.pane] as const;
		infill.quad(pane, course.outward, paint);
		lower = upper;
	}
	// A ground gate stands on the ground plane, which already closes its reveal.
	if (fill !== 'door' || !course.ground) emitSill(plan, lowest, [0, 1, 0]);
	emitSill(plan, lower, [0, -1, 0]);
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
	const slants = new Set(course.sections(bottom, top).map((v) => slantAt(slant, v)));
	const radius = width / 2;
	if (shape === 'round') {
		for (let i = 1; i < steps; i++) slants.add(radius * (1 - Math.cos((i * Math.PI) / steps)));
	}
	if (shape === 'arch') {
		const quarter = Math.ceil(steps / 2);
		for (let i = 0; i < quarter; i++) {
			slants.add(height - radius + radius * Math.sin((i * Math.PI) / 2 / quarter));
		}
	}
	return [...slants].sort((a, b) => a - b);
}

/** Samples both jambs once, shared by the bands above and below this cut. */
function paneCut(plan: OpeningPlan, t: number, smooth?: GlassNormal): PaneCut {
	const v = slantToV(plan.slant, t);
	const half = paneHalfWidth(plan, t);
	const ring = plan.course.ring(v);
	const jamb = (side: Side) => paneJamb(plan, ring, [v, t], side * half, smooth);
	return { v, t, half, left: jamb(-1), right: jamb(1) };
}

/** Samples the jamb `offset` meters from the pane's centerline. */
function paneJamb(
	{ course, center, depth, width, height }: OpeningPlan,
	ring: Ring,
	[v, t]: Range,
	offset: number,
	smooth?: GlassNormal
): Jamb {
	const wall = edgeWidth(ring, course.edge);
	const along = center * wall + offset;
	const face = along / Math.max(wall, 1e-6);
	const u = recessFraction(ring, course.edge, along, depth);
	const { position, uv } = course.vertex(u, v, depth, [0.5 + offset / width, t / height]);
	return { face, u, pane: { position, uv, normal: smooth?.(u, v) }, solid: course.vertex(face, v) };
}

/** Wall beside the opening, up to the mirrored neighbor in a joined row. */
function emitSides({ course, bay }: OpeningPlan, lower: PaneCut, upper: PaneCut, joined: boolean) {
	const { bays, cladding } = course;
	const [start, end] = [bay / bays, (bay + 1) / bays];
	const from = (face: number) => (joined && start > 0 ? 2 * start - face : start);
	course.panel(
		[from(lower.left.face), lower.left.face, lower.v],
		[from(upper.left.face), upper.left.face, upper.v],
		cladding
	);
	if (joined && end < 1) return;
	course.panel([lower.right.face, end, lower.v], [upper.right.face, end, upper.v], cladding);
}

/** Reveal normals belong to one band only. A fold can change the slope at a shared cut. */
function emitReveals(plan: OpeningPlan, lower: PaneCut, upper: PaneCut): void {
	const { course, center } = plan;
	const { opaque } = course.site.build;
	const foot = new Vector3(...course.vertex(center, lower.v).position);
	const up = new Vector3(...course.vertex(center, upper.v).position).sub(foot).normalize();
	const [x, , z] = course.outward;
	const lowerLeft = revealJamb(plan, lower, -1, up);
	const upperLeft = revealJamb(plan, upper, -1, up);
	const left = [lowerLeft.solid, lowerLeft.pane, upperLeft.pane, upperLeft.solid] as const;
	opaque.quad(left, [z, 0, -x], PAINTS.trim);
	const lowerRight = revealJamb(plan, lower, 1, up);
	const upperRight = revealJamb(plan, upper, 1, up);
	const right = [lowerRight.solid, upperRight.solid, upperRight.pane, lowerRight.pane] as const;
	opaque.quad(right, [-z, 0, x], PAINTS.trim);
}

/** Vertices of one jamb with the normal of their reveal. */
function revealJamb(plan: OpeningPlan, cut: PaneCut, side: Side, up: Vector3) {
	const { solid, pane } = side < 0 ? cut.left : cut.right;
	const normal = revealNormal(plan, cut, side, up);
	return {
		solid: { position: solid.position, uv: solid.uv, normal },
		pane: { position: pane.position, uv: pane.uv, normal }
	};
}

/** Smooth reveal normal pointing from the cut edge toward the pane's circle or jamb center. */
function revealNormal(plan: OpeningPlan, cut: PaneCut, side: Side, up: Vector3): Vec3 {
	const { shape, width, height, course } = plan;
	const radius = width / 2;
	const center = shape === 'round' ? radius : height - radius;
	const curved = shape === 'round' || (shape === 'arch' && cut.t > center);
	const across = -side * (curved ? cut.half : radius);
	const [x, , z] = course.outward;
	const rise = curved ? center - cut.t : 0;
	const normal = new Vector3(z, 0, -x).multiplyScalar(across).addScaledVector(up, rise).normalize();
	return [normal.x, normal.y, normal.z];
}

function panePaint({ fill, shape, width, height, room }: OpeningPlan): Paint {
	if (fill === 'door') return [Role.door, width, height, Pane.door];
	if (fill === 'louver') return PAINTS.louver;
	return [Role.glass, width, height, Pane[shape] + room * PANE_CODES];
}

function emitSill({ course, depth }: OpeningPlan, cut: PaneCut, normal: Vec3): void {
	const { v, half, left, right } = cut;
	if (half <= 1e-6) return;
	const inner = [course.vertex(right.u, v, depth), course.vertex(left.u, v, depth)] as const;
	const corners = [left.solid, right.solid, ...inner] as const;
	course.site.build.opaque.quad(corners, normal, PAINTS.trim);
}
