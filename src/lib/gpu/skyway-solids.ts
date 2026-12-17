/**
 * Single GPU geometry emitter converting CPU SkywayRun, SkywayPad, SkywayPatch, and
 * SkywayCoreMarker primitives into replaceable TriangleBatch records.
 * A8 cadence: layer slots rebuild only when that child's geometric revision changes.
 */

import { ShapeUtils, Vector2 } from 'three/webgpu';
import type { Section, Vec2, Vec3 } from '../sim/ports.ts';
import type {
	SkywayCoreMarker,
	SkywayLayerPlan,
	SkywayPad,
	SkywayPatch,
	SkywayRun
} from '../sim/skyways/skyway-plan.ts';
import { pigment, type Triangles } from './triangle-batch.ts';

interface SkywayRecord extends Triangles {
	readonly meta: number[];
}
type Meta = readonly [number, number, number, number];

const palette = {
	top: pigment(0xe8e2d6),
	bevel: pigment(0xc4bdb1),
	soffit: pigment(0xa69f93),
	coreRing: pigment(0xc45e4a),
	coreRim: pigment(0x9a4636),
	soffitInset: 0.14
} as const;

/** Emits all Runs, Pads, and Patches of one SkywayLayerPlan into a single replaceable record. */
export function skywayLayerSolid(
	layer: SkywayLayerPlan,
	layerIndex: number,
	loadSlots: ReadonlyMap<string, number>
): Triangles {
	const rec: SkywayRecord = { positions: [], paint: [], meta: [] };
	const gradeByRun = new Map(layer.runs.map((run) => [run.key, run.grade]));
	for (const run of layer.runs) {
		emitRun(rec, run, Math.min(1, run.grade / 0.08), layerIndex, loadSlots.get(run.key) ?? 0);
	}
	for (const pad of layer.pads) emitPad(rec, pad, layerIndex, loadSlots.get(pad.key) ?? 0);
	for (const patch of layer.patches) {
		const baseKey = patch.key.split(':')[0];
		const grade = Math.min(1, (gradeByRun.get(baseKey) ?? 0) / 0.08);
		emitPatch(rec, patch, [grade, layerIndex, loadSlots.get(baseKey) ?? 0, 1]);
	}
	return rec;
}

/** Emits roof-level architectural core rings for all 'needs-core' markers in one layer. */
export function skywayCoreSolid(cores: readonly SkywayCoreMarker[]): Triangles {
	const rec: Triangles = { positions: [], paint: [] };
	for (const marker of cores) emitCoreRing(rec, marker);
	return rec;
}

function emitRun(
	rec: SkywayRecord,
	run: SkywayRun,
	grade: number,
	layer: number,
	slot: number
): void {
	const { sections, thickness } = run;
	if (sections.length < 2) return;
	for (let i = 1; i < sections.length; i++) {
		const a = sectionCorners(sections[i - 1], thickness);
		const b = sectionCorners(sections[i], thickness);
		pushQuad(rec, a.lt, b.lt, b.rt, a.rt, palette.top, [grade, layer, slot, 1]);
		pushQuad(rec, a.lb, b.lb, b.lt, a.lt, palette.bevel, [grade, layer, slot, 0.82]);
		pushQuad(rec, a.rt, b.rt, b.rb, a.rb, palette.bevel, [grade, layer, slot, 0.82]);
		pushQuad(rec, a.lb, a.rb, b.rb, b.lb, palette.soffit, [grade, layer, slot, 0.68]);
	}
	if (run.capStart === 'flat') {
		const c = sectionCorners(sections[0], thickness);
		pushQuad(rec, c.lb, c.lt, c.rt, c.rb, palette.bevel, [grade, layer, slot, 0.78]);
	}
	if (run.capEnd === 'flat') {
		const c = sectionCorners(sections[sections.length - 1], thickness);
		pushQuad(rec, c.rb, c.rt, c.lt, c.lb, palette.bevel, [grade, layer, slot, 0.78]);
	}
}

function sectionCorners(s: Section, thickness: number) {
	const [px, py, pz] = s.point;
	const [nx, nz] = s.normal;
	const bL = Math.max(0.05, s.left * (1 - palette.soffitInset));
	const bR = Math.max(0.05, s.right * (1 - palette.soffitInset));
	return {
		lt: [px - nx * s.left, py, pz - nz * s.left] as Vec3,
		rt: [px + nx * s.right, py, pz + nz * s.right] as Vec3,
		lb: [px - nx * bL, py - thickness, pz - nz * bL] as Vec3,
		rb: [px + nx * bR, py - thickness, pz + nz * bR] as Vec3
	};
}

function emitPad(rec: SkywayRecord, pad: SkywayPad, layer: number, slot: number): void {
	if (pad.outer.length < 3) return;
	const holes = pad.holes.filter((h) => h.length >= 3);
	const all: Vec2[] = [...pad.outer, ...holes.flat()];
	const tris = ShapeUtils.triangulateShape(
		pad.outer.map(([x, z]) => new Vector2(x, z)),
		holes.map((h) => h.map(([x, z]) => new Vector2(x, z)))
	);
	const low = pad.y - pad.thickness;
	for (const [i0, i1, i2] of tris) {
		const [a, b, c] = [all[i0], all[i1], all[i2]];
		pushTri(rec, [a[0], pad.y, a[1]], [c[0], pad.y, c[1]], [b[0], pad.y, b[1]], palette.top, [
			0,
			layer,
			slot,
			1
		]);
		pushTri(rec, [a[0], low, a[1]], [b[0], low, b[1]], [c[0], low, c[1]], palette.soffit, [
			0,
			layer,
			slot,
			0.68
		]);
	}
	for (const ring of [pad.outer, ...holes]) emitRim(rec, ring, pad.y, low, [0, layer, slot, 0.82]);
}

function emitRim(
	rec: SkywayRecord,
	ring: readonly Vec2[],
	y: number,
	low: number,
	meta: Meta
): void {
	for (let i = 0; i < ring.length; i++) {
		const [p0, p1] = [ring[i], ring[(i + 1) % ring.length]];
		pushQuad(
			rec,
			[p0[0], low, p0[1]],
			[p1[0], low, p1[1]],
			[p1[0], y, p1[1]],
			[p0[0], y, p0[1]],
			palette.bevel,
			meta
		);
	}
}

function emitPatch(rec: SkywayRecord, patch: SkywayPatch, topMeta: Meta): void {
	const last = patch.grid.length - 1;
	for (let r = 1; r <= last; r++) {
		emitPatchRow(rec, patch.grid[r - 1], patch.grid[r], patch.thickness, r === last, topMeta);
	}
}

function emitPatchRow(
	rec: SkywayRecord,
	prev: readonly Vec3[],
	next: readonly Vec3[],
	thickness: number,
	outerEdge: boolean,
	topMeta: Meta
): void {
	const [g, l, s] = topMeta;
	const cols = Math.min(prev.length, next.length);
	for (let c = 1; c < cols; c++) {
		const [a, b, d, e] = [prev[c - 1], prev[c], next[c], next[c - 1]];
		const [ab, bb, db, eb] = [a, b, d, e].map(([x, y, z]): Vec3 => [x, y - thickness, z]);
		pushQuad(rec, a, b, d, e, palette.top, topMeta);
		pushQuad(rec, ab, eb, db, bb, palette.soffit, [g, l, s, 0.68]);
		if (outerEdge) pushQuad(rec, eb, db, d, e, palette.bevel, [g, l, s, 0.82]);
	}
}

function emitCoreRing(rec: Triangles, marker: SkywayCoreMarker): void {
	const [cx, cz] = marker.center;
	const outer = Math.max(0.9, marker.radius);
	const inner = outer * 0.65;
	const [y0, y1] = [marker.topY + 0.04, marker.topY + 0.32];
	const pt = (r: number, a: number, y: number): Vec3 => [
		cx + Math.cos(a) * r,
		y,
		cz + Math.sin(a) * r
	];
	for (let i = 0; i < 16; i++) {
		const [a0, a1] = [(i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2];
		const [o0, o1] = [pt(outer, a0, y1), pt(outer, a1, y1)];
		pushPlainQuad(rec, pt(inner, a0, y1), o0, o1, pt(inner, a1, y1), palette.coreRing);
		pushPlainQuad(rec, pt(outer, a0, y0), pt(outer, a1, y0), o1, o0, palette.coreRim);
	}
}

function pushQuad(
	rec: SkywayRecord,
	a: Vec3,
	b: Vec3,
	c: Vec3,
	d: Vec3,
	col: number,
	meta: Meta
): void {
	pushTri(rec, a, b, c, col, meta);
	pushTri(rec, a, c, d, col, meta);
}

function pushTri(rec: SkywayRecord, a: Vec3, b: Vec3, c: Vec3, col: number, meta: Meta): void {
	rec.positions.push(...a, ...b, ...c);
	rec.paint.push(col, col, col);
	rec.meta.push(...meta, ...meta, ...meta);
}

function pushPlainQuad(rec: Triangles, a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: number): void {
	rec.positions.push(...a, ...b, ...c, ...a, ...c, ...d);
	rec.paint.push(col, col, col, col, col, col);
}
