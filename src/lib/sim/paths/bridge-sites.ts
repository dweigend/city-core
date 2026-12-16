/** Ranks opposing bank sites by actual shore gradient and connected inland approaches. */

import { clamp } from 'three/src/math/MathUtils.js';
import { distance, dot, type Edge, mix, type Point } from '../grid/planar-geometry.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround, waterline } from '../terrain/waterline.ts';
import type { Approach } from './bridge-axis.ts';
import { direction, unit } from './planar-axis.ts';
import { across, type Graph, type Link, type Vertex } from './street-graph.ts';
import { rankProfile } from './street-widths.ts';

/** A possible landing. Accepted cuts move the remaining samples to the new quay link. */
export interface Site extends Approach {
	readonly normal: Point;
	readonly credit: number;
	readonly samples: Site[];
	edge: Link;
}

/** One crossing candidate, including shortcuts between sites on the same bank. */
export interface Crossing {
	readonly start: Site;
	readonly end: Site;
	readonly score: number;
}

const surveyPitch = 5;
const minimumSpan = 5;
const alignment = { bank: 0.7, approach: 0.45, skew: 0.45, offset: 0.2 };
const credit = { junction: 12, branches: 4, heading: 4 };

/** Samples long quays between junctions, without splitting any link until a deck fits. */
export function bridgeSites(graph: Graph, surface: TerrainSurface, span: number): Crossing[] {
	if (!surface.wet || span < minimumSpan) return [];
	const contour = waterline(surface);
	if (!contour.length) return [];
	const seen = new Set<Vertex>();
	const sites: Site[] = [];
	for (const edge of graph.edges) {
		if (edge.rank === 'quay') sites.push(...sampleQuay(edge, surface, contour, seen));
	}
	return pairSites(sites, span);
}

function sampleQuay(
	edge: Link,
	surface: TerrainSurface,
	contour: readonly Edge[],
	seen: Set<Vertex>
): Site[] {
	const samples: Site[] = [];
	const count = Math.ceil(edge.length / surveyPitch);
	for (let i = 0; i <= count; i++) {
		const end = i === count ? edge.to : undefined;
		const node = i === 0 ? edge.from : end;
		if (node && seen.has(node)) continue;
		if (node) seen.add(node);
		const point = node?.point ?? mix(edge.from.point, edge.to.point, i / count);
		const normal = bankGradient(surface, contour, point);
		samples.push({ edge, samples, point, normal, ...sightline(normal, node) });
	}
	return samples;
}

function pairSites(sites: Site[], span: number): Crossing[] {
	const pairs: Crossing[] = [];
	sites.forEach((start, i) => {
		for (let j = i + 1; j < sites.length; j++) {
			const end = sites[j];
			if (start.edge === end.edge) continue;
			const length = distance(start.point, end.point);
			if (length < minimumSpan || length > span) continue;
			const forward = direction(start.point, end.point);
			const back: Point = [-forward[0], -forward[1]];
			const facing = Math.min(dot(start.normal, forward), dot(end.normal, back));
			if (facing < alignment.bank) continue;
			const skew = length * (1 + alignment.skew * (1 - facing));
			const score = skew + penalty(start, forward, length) + penalty(end, back, length);
			pairs.push({ start, end, score });
		}
	});
	return pairs.sort((first, last) => first.score - last.score);
}

function penalty({ axis, credit }: Site, chord: Point, length: number): number {
	const lateral = Math.abs(axis[0] * chord[1] - axis[1] * chord[0]);
	return length * (1 - dot(axis, chord) + alignment.offset * lateral) - credit;
}

function sightline(normal: Point, node?: Vertex) {
	let best = { axis: normal, available: 0, credit: 0 };
	if (!node) return best;
	for (const edge of node.links) {
		if (edge.side < 0) continue;
		const inland = across(edge, node);
		const axis = direction(inland.point, node.point);
		const cosine = dot(normal, axis);
		if (cosine < alignment.approach) continue;
		const branches = Math.min(inland.links.length, credit.branches);
		const value =
			credit.junction + rankProfile[edge.rank].priority + branches + credit.heading * cosine;
		if (value > best.credit) best = { axis, credit: value, available: edge.length };
	}
	return best;
}

/** Differentiate at the nearest point of the real shore, even across a clipped meadow. */
function bankGradient(surface: TerrainSurface, contour: readonly Edge[], point: Point): Point {
	let nearest: Edge | undefined;
	let along = 0;
	let best = Infinity;
	for (const edge of contour) {
		const [start, end] = edge;
		const x = end[0] - start[0];
		const z = end[1] - start[1];
		const u = point[0] - start[0];
		const v = point[1] - start[1];
		const squared = x * x + z * z;
		if (!squared) continue;
		const fraction = clamp((x * u + z * v) / squared, 0, 1);
		const gap = (u - fraction * x) ** 2 + (v - fraction * z) ** 2;
		if (gap >= best) continue;
		best = gap;
		nearest = edge;
		along = fraction;
	}
	const [x, z] = nearest ? mix(...nearest, along) : point;
	const step = surface.spacing / 2;
	const height = (u: number, v: number) => sampleGround(surface, [u, v]).gap;
	return unit([
		height(x - step, z) - height(x + step, z),
		height(x, z - step) - height(x, z + step)
	]);
}
