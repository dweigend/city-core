/** Wall surface that cuts relief at the wall ends and mitres it with its depth. */

import type { FacadeLod, MaterialRole } from '../../facade/facade-types.ts';
import type { CutPlane, FacadeWall as EcoWall } from '../../facade/facade-wall.ts';
import { Surface } from '../../facade/surface-frame.ts';
import type { Point } from './eco-curve.ts';
import { fillLoftGrid, loadGridCell, type RowRoles } from './eco-loft-grid.ts';
import { type EcoMeshWriter, MIN_FACING, type WallFrame, wallFrameOf } from './eco-mesh-writer.ts';
import { CORNER_SIZE, Polygon, type Vertex, WALL_PLANES } from './eco-polygon.ts';
import { localPartyPlanes, mitreShift } from './eco-wall.ts';

/** Smallest cosine between the exact normal and the face of a round body, met by an octahedron. */
const ROUND_FACING = 0.3;
/** Cosine of the sharpest fold that still counts as one quad (37°). */
const MAX_BEND = 0.8;
/** Distance in meters by which rounding may push a face past a party plane. */
const CONTACT = 1e-6;

/** Shared buffers; every face is written before the next one is loaded. */
const FACE = new Polygon();
const TRIMMED = new Polygon();
const END_PART = new Polygon();
const RELIEF_PARTS: readonly Polygon[] = [new Polygon(), new Polygon(), new Polygon()];

/**
 * `Surface` whose polygons fan out to the corner bisectors within `wall.mitreZone`; members between
 * the zones stay square to the wall. Inherited primitives such as `panel` are mitred as well.
 *
 * A solid that crosses a wall joint is cut there. It stays closed when the neighboring wall builds
 * its mirror image, for example a post on every entry of `bayBorders()`.
 */
export class MitredSurface extends Surface {
	private readonly wallFrame: WallFrame;
	private readonly endPlane: CutPlane;
	/** Planes where the mitre changes its direction. */
	private readonly reliefPlanes: readonly CutPlane[];
	private readonly partyPlanes: readonly CutPlane[];

	/** Binds one wall to one mesh stream. */
	constructor(
		readonly wall: EcoWall,
		private readonly writer: EcoMeshWriter,
		lod: FacadeLod
	) {
		super(wall.scope, writer, lod);
		this.wallFrame = wallFrameOf(wall.scope);
		const { width, mitreZone, joints } = wall;
		const zones = [mitreZone, width - mitreZone].map((offset) => ({ x: 1, z: 0, offset }));
		this.endPlane = { x: 1, z: 0, offset: width };
		this.reliefPlanes = joints.start && joints.end ? zones : [...zones, WALL_PLANES.face];
		this.partyPlanes = localPartyPlanes(wall);
	}

	/** Sets `matMeta.yzw` of all following faces; `buildEco()` documents the channels. */
	paint(drift: number, phase: number, visibility: number): void {
		Object.assign(this.writer, { drift, phase, visibility });
	}

	/** Flat quad with counterclockwise corners, cut at the wall ends and mitred. */
	override quad(
		role: MaterialRole,
		x0: number,
		y0: number,
		z0: number,
		x1: number,
		y1: number,
		z1: number,
		x2: number,
		y2: number,
		z2: number,
		x3 = x2,
		y3 = y2,
		z3 = z2
	): void {
		FACE.start(4, false);
		FACE.place(0, x0, y0, z0);
		FACE.place(1, x1, y1, z1);
		FACE.place(2, x2, y2, z2);
		FACE.place(3, x3, y3, z3);
		this.emit(role, FACE);
	}

	/**
	 * Smooth surface through `rows` of points; folds above 41° stay creased. Columns × rows points
	 * outward, for example columns along +x and rows along +y for a wall face. `isLoop` wraps the
	 * columns, whose last point then repeats the first.
	 */
	loft(roles: RowRoles, rows: readonly (readonly Point[])[], isLoop = false): void {
		fillLoftGrid(rows, isLoop);
		const stride = rows[0].length * CORNER_SIZE;
		for (let r = 0; r + 1 < rows.length; r++) {
			const role = typeof roles === 'number' ? roles : roles[r];
			if (role !== null && role !== undefined) this.strip(role, r * stride, stride);
		}
	}

	/**
	 * Convex polygon with exact normals and custom UVs per corner, counterclockwise. The normals of
	 * coarse round bodies may leave the face normal by up to `ROUND_FACING`.
	 */
	patch(role: MaterialRole, corners: readonly Vertex[]): void {
		FACE.load(corners);
		this.emit(role, FACE, ROUND_FACING);
	}

	/** Writes the quads between two rows of the loft grid that start at `lower` and `stride` later. */
	private strip(role: MaterialRole, lower: number, stride: number): void {
		for (let c = 0; c + CORNER_SIZE < stride; c += CORNER_SIZE) {
			loadGridCell(FACE, lower + c, stride);
			this.emit(role, FACE);
		}
	}

	/**
	 * Cuts a convex polygon at both wall ends. Beyond a joint the neighboring wall continues, so that
	 * part is dropped. Beyond a free end it is flattened onto the end plane, which caps closed solids.
	 */
	private emit(role: MaterialRole, polygon: Polygon, minFacing = MIN_FACING): void {
		polygon.bound();
		const { width, joints } = this.wall;
		const stage = polygon.isFlush ? this.reliefPlanes.length : 0;
		if (polygon.minX >= 0 && polygon.maxX <= width) {
			this.cutRelief(role, polygon, minFacing, stage);
			return;
		}
		TRIMMED.clip(polygon, WALL_PLANES.start, 1);
		this.cutRelief(role, END_PART.clip(TRIMMED, this.endPlane, -1), minFacing, stage);
		if (!joints.start && polygon.minX < 0) {
			END_PART.clip(polygon, WALL_PLANES.start, -1).flatten(WALL_PLANES.start);
			this.cutRelief(role, END_PART, minFacing, stage);
		}
		if (!joints.end && polygon.maxX > width) {
			END_PART.clip(polygon, this.endPlane, 1).flatten(this.endPlane);
			this.cutRelief(role, END_PART, minFacing, stage);
		}
	}

	/**
	 * Splits relief where the mitre changes its direction: at the borders of the mitre zones, and at
	 * `z = 0` on walls with a free end.
	 */
	private cutRelief(role: MaterialRole, polygon: Polygon, minFacing: number, stage: number): void {
		const { reliefPlanes } = this;
		let next = stage;
		while (next < reliefPlanes.length && !polygon.crosses(reliefPlanes[next])) next++;
		if (next === reliefPlanes.length) {
			this.mitre(polygon);
			this.cutParty(role, polygon, minFacing);
			return;
		}
		const part = RELIEF_PARTS[next];
		this.cutRelief(role, part.clip(polygon, reliefPlanes[next], 1), minFacing, next + 1);
		this.cutRelief(role, part.clip(polygon, reliefPlanes[next], -1), minFacing, next + 1);
	}

	/** Flattens everything past a party plane onto it, which keeps closed solids closed. */
	private cutParty(role: MaterialRole, polygon: Polygon, minFacing: number, stage = 0): void {
		const isCut = (plane: CutPlane, i: number) => i >= stage && polygon.reach(plane, 1) > CONTACT;
		const next = this.partyPlanes.findIndex(isCut);
		if (next < 0) {
			this.write(role, polygon, minFacing);
			return;
		}
		const plane = this.partyPlanes[next];
		this.cutParty(role, new Polygon().clip(polygon, plane, -1), minFacing, next + 1);
		const beyond = new Polygon().clip(polygon, plane, 1).flatten(plane);
		this.cutParty(role, beyond, minFacing, next + 1);
	}

	/** Writes a polygon as triangles and nearly planar quads with one normal each. */
	private write(role: MaterialRole, polygon: Polygon, minFacing: number): void {
		polygon.tidy();
		const { writer, wallFrame } = this;
		for (; polygon.count > 4; polygon.remove(1), polygon.bend()) {
			writer.polygon(wallFrame, role, polygon, 0, 3, minFacing);
		}
		if (polygon.count === 3) writer.polygon(wallFrame, role, polygon, 0, 3, minFacing);
		if (polygon.count < 4) return;
		const first = polygon.foldBetween(1, 3);
		const second = polygon.foldBetween(2, 0);
		if (first > MAX_BEND || second > MAX_BEND) {
			writer.polygon(wallFrame, role, polygon, first > MAX_BEND ? 0 : 1, 4, minFacing);
			return;
		}
		// Strongly folded quads become two flat triangles along the gentler diagonal.
		const corner = first > second ? 0 : 1;
		writer.polygon(wallFrame, role, polygon, corner, 3, minFacing);
		writer.polygon(wallFrame, role, polygon, corner + 2, 3, minFacing);
	}

	/** Leads relief within the mitre zones to the corner bisectors. */
	private mitre(polygon: Polygon): void {
		const { width, mitreZone } = this.wall;
		if (polygon.minX >= mitreZone && polygon.maxX <= width - mitreZone) return;
		const { values, count } = polygon;
		for (let i = 0; i < count * CORNER_SIZE; i += CORNER_SIZE) {
			values[i] += mitreShift(this.wall, values[i], values[i + 2]);
		}
	}
}
