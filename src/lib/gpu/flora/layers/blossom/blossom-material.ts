/** Blossom and fruit clusters that open, set fruit and swing on their living parents (A5, A8). */

import {
	attribute,
	cameraPosition,
	float,
	instanceIndex,
	mix,
	positionGeometry,
	select,
	smoothstep,
	varying,
	vec3,
	vec4
} from 'three/tsl';
import { DoubleSide, type MeshToonNodeMaterial, type Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import type { BlossomHost } from '../../../../sim/flora/growers/blossom/blossom-types.ts';
import {
	applyGouache,
	createGouacheMaterial,
	type GouachePaint,
	viewNormal
} from '../../craft/gouache-shading.ts';
import { sampleBloom } from '../../craft/season-tsl.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';
import { type BlossomParents, sampleParent } from './cluster-parent.ts';
import {
	type ClusterFrame,
	clusterFrame,
	clusterSwing,
	swingAxis,
	swingVector
} from './cluster-pose.ts';
import { ClusterTable, type StalkNodes } from './cluster-table.ts';
import { paintOrgan } from './organ-ink.ts';
import { type OrganState, organState, organSurface } from './organ-shape.ts';

type Scalar = Node<'float'>;
type Row = Node<'vec4'>;

/** Stalk width as a share of the cluster radius, and its least half width in meters. */
const STALK_WIDTH = 0.035;
const LEAST_STALK = 0.0035;

/** Buffers and look of one blossom draw. */
export interface BlossomSource {
	readonly kind: BlossomHost;
	/** Three rows per cluster, as in `BlossomLayer.clusters`. */
	readonly clusters: InstanceRows;
	readonly parents: BlossomParents;
	/** World height in meters that hanging clusters do not grow through. */
	readonly ground: Scalar;
}

/** Inputs that the vertex pose and the fragment paint share. */
interface ClusterNodes {
	/** Host, curve station, heading and reach. */
	readonly seat: Row;
	/** Species, cluster kind, length and radius. */
	readonly form: Row;
	readonly phase: Scalar;
	/** Stalk number and organ flag. */
	readonly part: Node<'vec2'>;
	readonly shape: Row;
	readonly stalk: StalkNodes;
	readonly organ: OrganState;
	/** Share in [0, 1] of the season in which the cluster exists. */
	readonly life: Scalar;
	/** Pigment and scale of flower and fruit. */
	readonly flower: Row;
	readonly fruit: Row;
	readonly inks: Record<'heart' | 'stalk' | 'pale', Node<'vec3'>>;
}

/** Material of all clusters on one kind of host. The caller disposes it. */
export function createBlossomMaterial(
	source: BlossomSource,
	uniforms: FloraUniforms
): MeshToonNodeMaterial {
	const cluster = readCluster(source.clusters, uniforms);
	const material = createGouacheMaterial(uniforms.craft, { side: DoubleSide });
	const { position, normal, at } = poseCluster(source, cluster, uniforms);
	material.positionNode = position;
	material.normalNode = viewNormal(normal);
	const { visible, ...paint } = paintCluster(cluster, at);
	material.maskNode = visible;
	applyGouache(material, uniforms.craft, paint);
	return material;
}

function readCluster(clusters: InstanceRows, { season }: FloraUniforms): ClusterNodes {
	const [seat, form, timing] = [0, 1, 2].map((row) => clusters.read(instanceIndex, row).toVar());
	const table = new ClusterTable();
	const row = table.rowOf(form.x).toVar();
	const part = attribute<'vec2'>('part', 'vec2');
	const stalk = table.stalk(row, part.x);
	const bloom = sampleBloom(season, form.x, timing.y);
	const flower = season.read(form.x, 'flower').toVar();
	const fruit = season.read(form.x, 'fruit').toVar();
	const { budWeight, bloomWeight, fruitWeight } = bloom;
	return {
		...{ seat, form, part, stalk, flower, fruit, phase: timing.x, shape: table.shape(row) },
		organ: organState(stalk, bloom, { flower: flower.w, fruit: fruit.w }),
		life: budWeight.add(bloomWeight).add(fruitWeight).mul(5).saturate(),
		inks: {
			heart: table.ink(row, 'heart'),
			stalk: table.ink(row, 'stalk'),
			pale: table.ink(row, 'pale')
		}
	};
}

/** Places every vertex on the swinging cluster. */
function poseCluster(
	{ kind, parents, ground }: BlossomSource,
	{ seat, form, phase, part, shape, stalk, organ, life }: ClusterNodes,
	uniforms: FloraUniforms
) {
	const place = { host: seat.x.add(0.5).toUint(), station: seat.y, species: form.x };
	const parent = sampleParent(kind, parents, uniforms, place);
	const isOrgan = part.y.greaterThan(0.5);
	// Upright heads on climbers lean away from their wall.
	const lean = float(kind === 'climbing' ? 1.5 : 0.1);
	const frame = clusterFrame(seat.z, shape.w.greaterThan(0.5), lean);
	const swing = clusterSwing(frame, uniforms, { phase, length: form.z, softness: shape.z });
	const atEnd = select(isOrgan, float(1), positionGeometry.y);
	const node = mix(stalk.start.xyz, stalk.end.xyz, atEnd).toVar();
	const across = frame.side.mul(node.x).add(frame.outward.mul(node.z)).mul(form.w);
	const center = swingAxis(frame, swing, node.y).add(swingVector(across, frame, swing, node.y));
	const root = parent.pos.add(frame.heading.mul(seat.w)).toVar();
	const grown = smoothstep(0.38, 0.92, parent.growth);
	// Clusters close to the ground stay short instead of growing through it.
	const isWallPlant = kind === 'climbing' || kind === 'hanging';
	const clearance = root.y.sub(ground).div(form.z.max(0.05)).sub(0.15).clamp();
	const room = isWallPlant ? clearance : float(1);
	const scale = uniforms.blossomScale.mul(life).mul(grown).mul(room).toVar();
	const middle = root.add(center.mul(scale)).toVar();
	const surface = organSurface(stalk, frame, organ);
	const petal = swingVector(surface.offset, frame, swing, node.y).mul(form.w).mul(organ.radius);
	const ribbon = stalkSide(stalk, frame, form).mul(positionGeometry.x);
	const toViewer = cameraPosition.sub(middle);
	const side = ribbon.cross(toViewer);
	const width = form.w.mul(STALK_WIDTH).max(LEAST_STALK);
	const edge = side.div(side.length().max(1e-4)).mul(width);
	return {
		position: middle.add(select(isOrgan, petal, edge).mul(scale)),
		normal: select(isOrgan, swingVector(surface.normal, frame, swing, node.y), frame.heading),
		at: surface.at
	};
}

/** Direction of a stalk in world axes. */
function stalkSide({ start, end }: StalkNodes, frame: ClusterFrame, form: Row): Node<'vec3'> {
	const along = end.xyz.sub(start.xyz).mul(vec3(form.w, form.z, form.w));
	return frame.side.mul(along.x).add(frame.axis.mul(along.y)).add(frame.outward.mul(along.z));
}

function paintCluster(
	{ form, part, shape, stalk, organ, flower, fruit, inks }: ClusterNodes,
	at: Node<'vec2'>
): GouachePaint & { readonly visible: Node<'bool'> } {
	// WebGPU guarantees only 16 interpolated vectors, so scalars travel together.
	const state = varying(vec4(organ.open, organ.fruiting, organ.ripe, stalk.start.w)).toVar();
	const place = varying(vec4(at, part.y, form.x)).toVar();
	const painted = paintOrgan({
		...{ at: place.xy, open: state.x, fruiting: state.y, ripe: state.z, organ: state.w },
		shape: varying(shape),
		isPea: place.w.sub(SPECIES_CATALOG.blauregen.index).abs().lessThan(0.5),
		inks: {
			flower: varying(flower.rgb),
			fruit: varying(fruit.rgb),
			heart: varying(inks.heart),
			pale: varying(inks.pale)
		}
	});
	const isStalk = place.z.lessThan(0.5);
	return {
		visible: isStalk.or(painted.visible),
		pigment: select(isStalk, varying(inks.stalk), painted.pigment),
		crown: select(isStalk, float(0.55), painted.crown)
	};
}
