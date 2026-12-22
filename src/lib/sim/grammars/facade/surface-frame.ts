/**
 * Metric local wall frame of one scope (A9): x runs along the wall, y up, z outward, all in
 * meters from the scope origin. Shapes never see world coordinates.
 */

import { Matrix4 } from 'three/src/math/Matrix4.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { Scope } from '../../envelope/envelope-scope.ts';
import type { FacadeLod, MaterialRole } from './facade-types.ts';
import type { MeshWriter } from './mesh-writer.ts';

/** Bit masks selecting the visible faces of a box or prism. */
export const Face = Object.freeze({
	front: 1,
	left: 2,
	right: 4,
	bottom: 8,
	top: 16,
	back: 32,
	/** Every face except the buried back. */ exposed: 31,
	/** Front, bottom and top only, for strips that run into neighbors. */ strip: 25
} as const);

/** Faces of a block that stands on the wall between a sill and a head: front and both sides. */
export const UPRIGHT = Face.front | Face.left | Face.right;

/** Smallest emitted panel edge in meters. */
const MIN_PANEL = 0.0001;
/** Smallest emitted solid edge in meters. */
const MIN_SOLID = 0.001;
/** Unbounded x interval of a wall without party neighbors. */
const OPEN: readonly [number, number] = Object.freeze([-Infinity, Infinity]);

/** Binds one scope to one mesh stream and emits metric primitives without per-vertex allocation. */
export class Surface {
	private readonly frame: Matrix4;
	private readonly corners = new Float64Array(12);

	/**
	 * Binds the origin and unit axes of a wall scope to a target stream. Every corner is clamped into
	 * the local x interval `limits`, so relief never crosses a neighbor's party plane.
	 */
	constructor(
		readonly scope: Scope,
		readonly mesh: MeshWriter,
		readonly lod: FacadeLod,
		private readonly limits: readonly [number, number] = OPEN
	) {
		const { origin, u, v, w } = scope;
		this.frame = new Matrix4()
			.makeBasis(new Vector3(...u), new Vector3(...v), new Vector3(...w))
			.setPosition(...origin);
	}

	/** Quad with counterclockwise corners seen from outside; omit the fourth for a triangle. */
	quad(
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
		const corners = this.corners;
		const [min, max] = this.limits;
		corners[0] = Math.min(max, Math.max(min, x0));
		corners[1] = y0;
		corners[2] = z0;
		corners[3] = Math.min(max, Math.max(min, x1));
		corners[4] = y1;
		corners[5] = z1;
		corners[6] = Math.min(max, Math.max(min, x2));
		corners[7] = y2;
		corners[8] = z2;
		corners[9] = Math.min(max, Math.max(min, x3));
		corners[10] = y3;
		corners[11] = z3;
		this.mesh.face(this.frame, role, corners);
	}

	/** Outward-facing rectangle `[x0, x1] × [y0, y1]` at depth `z`. */
	panel(role: MaterialRole, x0: number, x1: number, y0: number, y1: number, z: number): void {
		if (x1 - x0 < MIN_PANEL || y1 - y0 < MIN_PANEL) return;
		this.quad(role, x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z);
	}

	/** Panel of twice `half` meters centered on `x`. */
	post(role: MaterialRole, x: number, half: number, y0: number, y1: number, z: number): void {
		this.panel(role, x - half, x + half, y0, y1, z);
	}

	/** Edge from `(x0, y0)` to `(x1, y1)` extruded from depth `z0` to `z1`. */
	extrude(
		role: MaterialRole,
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		z0: number,
		z1: number
	): void {
		this.quad(role, x0, y0, z0, x1, y1, z0, x1, y1, z1, x0, y0, z1);
	}

	/** Axis-aligned box; `mask` selects faces (default: all but the buried back). */
	box(
		role: MaterialRole,
		x0: number,
		x1: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number,
		mask: number = Face.exposed
	): void {
		if (x1 - x0 < MIN_SOLID || y1 - y0 < MIN_SOLID || z1 - z0 < MIN_SOLID) return;
		if (mask & Face.front) this.panel(role, x0, x1, y0, y1, z1);
		if (mask & Face.back) this.quad(role, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
		if (mask & Face.left) this.quad(role, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
		if (mask & Face.right) this.quad(role, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
		if (mask & Face.bottom) this.extrude(role, x0, y0, x1, y0, z0, z1);
		if (mask & Face.top) this.extrude(role, x0, y1, x1, y1, z1, z0);
	}

	/** Box of twice `half` meters centered on `x`. */
	block(
		role: MaterialRole,
		x: number,
		half: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number,
		mask?: number
	): void {
		this.box(role, x - half, x + half, y0, y1, z0, z1, mask);
	}

	/** Triangular prism (pediment) with apex at mid-width; default mask front, left and right. */
	prism(
		role: MaterialRole,
		x0: number,
		x1: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number,
		mask: number = UPRIGHT
	): void {
		if (x1 - x0 < MIN_SOLID || y1 - y0 < MIN_SOLID || z1 - z0 < MIN_SOLID) return;
		const x = (x0 + x1) / 2;
		if (mask & Face.front) this.quad(role, x0, y0, z1, x1, y0, z1, x, y1, z1);
		if (mask & Face.back) this.quad(role, x1, y0, z0, x0, y0, z0, x, y1, z0);
		if (mask & Face.left) this.extrude(role, x0, y0, x, y1, z1, z0);
		if (mask & Face.right) this.extrude(role, x, y1, x1, y0, z1, z0);
		if (mask & Face.bottom) this.extrude(role, x0, y0, x1, y0, z0, z1);
	}

	/** Flat diagonal strip of `width` meters from `(x0, y0)` to `(x1, y1)` at depth `z`. */
	beam(
		role: MaterialRole,
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		width: number,
		z: number
	): void {
		const scale = (width * 0.5) / Math.hypot(x1 - x0, y1 - y0);
		if (!Number.isFinite(scale) || width < 0.002) return;
		const u = (y0 - y1) * scale;
		const v = (x1 - x0) * scale;
		this.quad(role, x0 - u, y0 - v, z, x1 - u, y1 - v, z, x1 + u, y1 + v, z, x0 + u, y0 + v, z);
	}
}
