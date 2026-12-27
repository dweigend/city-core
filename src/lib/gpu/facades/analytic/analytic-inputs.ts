/** Live uniforms of the analytic view and the ray frames that its vertex stage hands to each ray. */

import {
	attribute,
	cameraPosition,
	cross,
	positionGeometry,
	uniformArray,
	varying,
	vec3,
	vec4,
	vertexIndex
} from 'three/tsl';
import { type Node, type Vector3, Vector4 } from 'three/webgpu';
import {
	ANALYTIC_VECTORS,
	type AnalyticSpec
} from '../../../sim/grammars/brutalist/core/analytic-spec.ts';
import type { BrutalistParams } from '../../../sim/grammars/index.ts';
import { BRUTALIST_FINISHES, finishScale } from '../brutalist-finish.ts';
import type { EnvelopeOverrides } from '../facade-overrides.ts';

export type Scalar = Node<'float'>;
export type Pair = Node<'vec2'>;
export type Vector = Node<'vec3'>;
export type Record4 = Node<'vec4'>;

/** Flat values of the entered face. The march reads these instead of indexing the uniforms. */
export interface FaceRecord {
	/** Cell size in `xy` and cell count in `zw`. */
	readonly grid: Record4;
	/** Opening half extents in `xy`, relief depth in `z`, slab spacing in `w`. */
	readonly opening: Record4;
	/** Chart half width, top and bottom in `xyz`; whole random key of the face in `w`. */
	readonly bounds: Record4;
}

/** Ray in local axes: along a wall, up and into the building, against the outward axis. */
export interface RayFrame {
	/** Point where the ray enters the hull. */
	readonly start: Vector;
	/** Vector from the eye to the entry point in local axes. */
	readonly ray: Vector;
	readonly along: Vector;
	readonly up: Vector;
	readonly outward: Vector;
	/** Direction to the sun in along, up and outward components. */
	readonly sun: Vector;
}

/** Frame of one wall or roof with the relief on it. Depth starts at its plane. */
export interface FaceChart extends RayFrame {
	readonly record: FaceRecord;
}

/** Authored values that shade the relief without changing its shape. */
type Surface = Pick<BrutalistParams, 'finish' | 'tone' | 'glow' | 'glass'>;
/** Live renderer overrides; a surface value that is missing or `null` keeps the authored one. */
export type SurfaceOverrides = Readonly<EnvelopeOverrides> & {
	readonly [Key in keyof Surface]?: Surface[Key] | null;
};

/** Three axes of a ray frame. */
type Axes = Pick<RayFrame, 'along' | 'up' | 'outward'>;

const VECTORS = ANALYTIC_VECTORS + 4;

/** Seventeen vec4 uniforms, all written at scene or frame cadence without a shader rebuild (A8). */
export class AnalyticInputs {
	private readonly values = Array.from({ length: VECTORS }, () => new Vector4());
	private readonly table = uniformArray<'vec4'>(this.values, 'vec4');
	/** Corner radius, fillet width, opening radius and splay. */
	readonly rounding = this.vector(ANALYTIC_VECTORS - 3);
	/** Slab half height, slab setback, upward gradient and width of the fillet around a pane. */
	readonly slabs = this.vector(ANALYTIC_VECTORS - 2);
	/** Values of the active field; see `form()` in `analytic-spec.ts`. */
	readonly form = this.vector(ANALYTIC_VECTORS - 1);
	/** Finish layer, repeats per meter across and up, and albedo contrast. */
	readonly finish = this.vector(ANALYTIC_VECTORS);
	/** Tone, lit share, mixed glazing and the width of a pixel per meter of distance. */
	readonly optics = this.vector(ANALYTIC_VECTORS + 1);
	/** Half extents of the authored box and height of its center above the grid center. */
	readonly hull = this.vector(ANALYTIC_VECTORS + 3);
	private readonly origin = this.vector(ANALYTIC_VECTORS - 4);

	/** Scene cadence: copies the packed relief and the extents of the hull. */
	writeRelief({ payload, center, size }: AnalyticSpec): void {
		for (let i = 0; i < ANALYTIC_VECTORS; i++) this.values[i].fromArray(payload, i * 4);
		const rise = center[1] - this.values[ANALYTIC_VECTORS - 4].y;
		this.values[ANALYTIC_VECTORS + 3].set(size[0] / 2, size[1] / 2, size[2] / 2, rise);
	}

	/** Frame cadence: writes the authored surface values under the live overrides. */
	writeSurface(authored: Surface, overrides: SurfaceOverrides, floorHeight: number): void {
		const finish = overrides.finish ?? authored.finish;
		const glass = overrides.glass ?? authored.glass;
		const [across, upward, contrast] = finishScale(finish);
		const layer = BRUTALIST_FINISHES.indexOf(finish);
		this.values[ANALYTIC_VECTORS].set(layer, across, upward || 1 / floorHeight, contrast);
		const optics = this.values[ANALYTIC_VECTORS + 1];
		optics.x = overrides.tone ?? authored.tone;
		optics.y = overrides.glow ?? authored.glow;
		optics.z = glass === 'mixed' ? 1 : 0;
	}

	/** Frame cadence: pixel footprint in radians and the unit direction to the sun. */
	track(pixel: number, sun: Vector3): void {
		this.values[ANALYTIC_VECTORS + 1].w = pixel;
		this.values[ANALYTIC_VECTORS + 2].set(sun.x, sun.y, sun.z, 0);
	}

	/** Selects the record in the vertex stage. `BoxGeometry` orders its faces ±x, ±y, ±z. */
	chart(): FaceChart {
		const kind = vertexIndex.div(8).mul(3).toVar();
		const record = (slot: number) => this.table.element(kind.add(slot)) as unknown as Record4;
		const outward = attribute<'vec3'>('normal', 'vec3');
		// Only the normal crosses the march. The other axes follow from it once a surface is found.
		const axes = faceAxes(flat(outward, 'analyticOutward'));
		const { start, ...frame } = this.frame(faceAxes(outward), axes);
		const key = this.origin.w.add(vertexIndex.div(4).toFloat().mul(61));
		return {
			...frame,
			start: vec3(start.xy, 0),
			record: {
				grid: flat(record(0), 'analyticGrid'),
				opening: flat(record(1), 'analyticOpening'),
				bounds: flat(vec4(record(2).xyz, key), 'analyticBounds')
			}
		};
	}

	/** Frame of the whole building: east, up and south from the grid center, for every face. */
	body(): RayFrame {
		const axes = { along: vec3(1, 0, 0), up: vec3(0, 1, 0), outward: vec3(0, 0, -1) };
		return this.frame(axes, axes);
	}

	/** Relief of a face kind for programs that choose the wall per pixel: 0 sides, 1 roof, 2 fronts. */
	face(kind: 0 | 1 | 2): FaceRecord {
		const [grid, opening, bounds] = [0, 1, 2].map((slot) => this.vector(kind * 3 + slot));
		return { grid, opening, bounds: vec4(bounds.xyz, this.origin.w.add(kind * 61)) };
	}

	private frame(vertexAxes: Axes, axes: Axes): RayFrame {
		const inward = vec3(1, 1, -1);
		const start = project(positionGeometry.sub(this.origin.xyz), vertexAxes).mul(inward);
		const ray = project(positionGeometry.sub(cameraPosition), vertexAxes).mul(inward);
		return {
			...axes,
			start: varying(start, 'analyticStart'),
			ray: varying(ray, 'analyticRay'),
			sun: project(this.vector(ANALYTIC_VECTORS + 2).xyz, axes)
		};
	}

	private vector(index: number): Record4 {
		return this.table.element(index) as unknown as Record4;
	}
}

/** Components of a vector along, up and outward. */
export function project(value: Vector, { along, up, outward }: Axes): Vector {
	return vec3(value.dot(along), value.dot(up), value.dot(outward));
}

function faceAxes(outward: Vector): Axes {
	const isRoof = outward.y.abs().greaterThan(0.5);
	const up = isRoof.select(vec3(0, 0, -1), vec3(0, 1, 0));
	return { along: cross(up, outward), up, outward };
}

function flat<Type extends 'vec3' | 'vec4'>(node: Node<Type>, name: string): Node<Type> {
	return varying(node, name).setInterpolation('flat') as unknown as Node<Type>;
}
