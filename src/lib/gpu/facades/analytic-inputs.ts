/** Live uniforms of the analytic view and the wall record that its vertex stage hands to each ray. */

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
} from '../../sim/grammars/brutalist/core/analytic-spec.ts';
import type { BrutalistParams } from '../../sim/grammars/index.ts';
import { BRUTALIST_FINISHES, finishScale } from './brutalist-finish.ts';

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

/** Ray and frame of the entered face. Local axes run along the wall, up and into the building. */
export interface FaceChart {
	readonly record: FaceRecord;
	/** Entry point on the wall plane; its depth is zero. */
	readonly entry: Pair;
	/** Vector from the eye to the entry point in local axes. */
	readonly ray: Vector;
	readonly along: Vector;
	readonly up: Vector;
	readonly outward: Vector;
	/** Direction to the sun in along, up and outward components. */
	readonly sun: Vector;
}

const VECTORS = ANALYTIC_VECTORS + 3;

/** Fifteen vec4 uniforms, all written at scene or frame cadence without a shader rebuild (A8). */
export class AnalyticInputs {
	private readonly values = Array.from({ length: VECTORS }, () => new Vector4());
	private readonly table = uniformArray<'vec4'>(this.values, 'vec4');
	/** Corner radius, fillet width, opening radius and splay. */
	readonly rounding = this.vector(ANALYTIC_VECTORS - 2);
	/** Slab half height, slab setback, upward gradient and width of the fillet around a pane. */
	readonly slabs = this.vector(ANALYTIC_VECTORS - 1);
	/** Finish layer, repeats per meter across and up, and albedo contrast. */
	readonly finish = this.vector(ANALYTIC_VECTORS);
	/** Tone, lit share, mixed glazing and the width of a pixel per meter of distance. */
	readonly optics = this.vector(ANALYTIC_VECTORS + 1);

	/** Scene cadence: copies the packed relief and the authored surface values. */
	write({ payload }: AnalyticSpec, design: BrutalistParams, floorHeight: number): void {
		for (let i = 0; i < ANALYTIC_VECTORS; i++) this.values[i].fromArray(payload, i * 4);
		const [across, upward, contrast] = finishScale(design.finish);
		const layer = BRUTALIST_FINISHES.indexOf(design.finish);
		this.values[ANALYTIC_VECTORS].set(layer, across, upward || 1 / floorHeight, contrast);
		const optics = this.values[ANALYTIC_VECTORS + 1];
		optics.set(design.tone, design.glow, design.glass === 'mixed' ? 1 : 0, optics.w);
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
		const isRoof = outward.y.abs().greaterThan(0.5);
		const up = isRoof.select(vec3(0, 0, -1), vec3(0, 1, 0));
		const along = cross(up, outward);
		const project = (point: Vector) => vec3(point.dot(along), point.dot(up), point.dot(outward));
		const origin = this.vector(ANALYTIC_VECTORS - 3);
		const entry = project(positionGeometry.sub(origin.xyz)).xy;
		const ray = project(positionGeometry.sub(cameraPosition)).mul(vec3(1, 1, -1));
		const key = origin.w.add(vertexIndex.div(4).toFloat().mul(61));
		const bounds = vec4(record(2).xyz, key);
		return {
			record: {
				grid: flat(record(0), 'analyticGrid'),
				opening: flat(record(1), 'analyticOpening'),
				bounds: flat(bounds, 'analyticBounds')
			},
			entry: varying(entry, 'analyticEntry'),
			ray: varying(ray, 'analyticRay'),
			along: flat(along, 'analyticAlong'),
			up: flat(up, 'analyticUp'),
			outward: flat(outward, 'analyticOutward'),
			sun: flat(project(this.vector(ANALYTIC_VECTORS + 2).xyz), 'analyticSun')
		};
	}

	private vector(index: number): Record4 {
		return this.table.element(index) as unknown as Record4;
	}
}

function flat<Type extends 'vec3' | 'vec4'>(node: Node<Type>, name: string): Node<Type> {
	return varying(node, name).setInterpolation('flat') as unknown as Node<Type>;
}
