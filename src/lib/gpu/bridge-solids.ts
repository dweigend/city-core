/** Builds a structural bridge batch with a flush carriageway inlay, tapered curbs, piers and abutments. */

import { attribute } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { mix, type Ring } from '../sim/grid/planar-geometry.ts';
import { type BridgeSection, offset, ramp, taper } from '../sim/paths/bridge-axis.ts';
import { type BridgeDeck, deckHeight, slab } from '../sim/paths/bridge-deck.ts';
import type { Bridge } from '../sim/paths/bridge-seats.ts';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import type { FlowView } from './flow-view.ts';
import type { PavingMaterial } from './paving-material.ts';
import { ink, majorHalfWidth, ribbonLimit } from './ribbon-selection.ts';
import { pigment, type Triangles } from './triangle-batch.ts';

type Side = readonly [number, number];
const curb = { height: 0.7, width: 0.14 };
const support = { spacing: 24, depth: 0.35, halfWidth: 1.1, foundation: 0.5, abutment: 0.45 };
const concrete = pigment(0xf8f2e4);
const wall = pigment(0xbfc2c5);
const epsilon = 1e-4;
const railEdges: readonly Side[] = [
	[0, 1],
	[2, 3]
];
const boxEdges: readonly Side[] = [...railEdges, [1, 2], [3, 0]];

/** Builds one replaceable record per crossing. Heights follow the surveyed deck profile. */
export function bridgeSolid(view: FlowView, { edge, deck }: Bridge): Triangles {
	const record: Triangles = { positions: [], paint: [] };
	const { sections, span } = deck;
	const last = sections.length - 1;
	const inlay = inlayWidth(view, deck);
	for (let i = 1; i <= last; i++) {
		const start = sections[i - 1];
		const end = sections[i];
		const pair = [start, end, end, start];
		const top = pair.map(({ at }) => deckHeight(deck, at));
		const paint = (code: number) =>
			pair.map(
				({ at }) =>
					code | (Math.round(edge.flow * 255) << 8) | (Math.round(taper(at, span) * 255) << 16)
			);
		deckSegment(record, start, end, inlay, top, paint, [i === 1, i === last]);
		rails(record, pair, top, span);
	}
	abutment(record, view.surface, sections[0], sections[1], deck.first);
	abutment(record, view.surface, sections[last], sections[last - 1], deck.last);
	const divisions = Math.ceil(span / support.spacing);
	for (let i = 1; i < divisions; i++)
		pier(record, view.surface, deck, ramp + (span * i) / divisions);
	return record;
}

/** Deck surfaces use the live path palette. The owning draw releases the material. */
export function bridgeMaterial(paving: PavingMaterial): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({
		flatShading: true,
		roughness: 1,
		fog: false,
		polygonOffset: true,
		polygonOffsetFactor: -1,
		polygonOffsetUnits: -1
	});
	const paint = attribute('paint', 'vec4');
	material.colorNode = paint.a.lessThan(0.5).select(paving.deck(paint.rgb), paint.rgb);
	return material;
}

function inlayWidth(view: FlowView, deck: BridgeDeck) {
	const clear = Math.max(deck.width / 2 - curb.width, deck.width / 4);
	const width = (foot: BridgeSection) => {
		if (foot.street === undefined) return clear;
		const flow = view.network.edges[foot.street].flow;
		return Math.min(foot.half, majorHalfWidth(flow), ribbonLimit(view.widths[foot.street]));
	};
	const start = width(deck.sections[0]);
	const end = width(deck.sections[deck.sections.length - 1]);
	return ({ at }: BridgeSection) => {
		const half = at < ramp ? start : end;
		return half + (clear - half) * taper(at, deck.span);
	};
}

function deckSegment(
	record: Triangles,
	start: BridgeSection,
	end: BridgeSection,
	inlay: (section: BridgeSection) => number,
	top: number[],
	paint: (code: number) => number[],
	caps: readonly [boolean, boolean]
): void {
	const bed = top.map((height) => height - slab.thickness);
	const outer = band(start, end, [-start.half, start.half], [-end.half, end.half]);
	const edges: Side[] = [...railEdges];
	if (caps[0]) edges.push([3, 0]);
	if (caps[1]) edges.push([1, 2]);
	walls(record, outer, bed, top, edges, wall);
	quad(record, outer, bed, wall, false);
	const near = inlay(start);
	const far = inlay(end);
	// Non-overlapping top strips keep carriageway and shoulders coplanar-free.
	quad(record, band(start, end, [-near, near], [-far, far]), top, paint(ink.major), true);
	if (start.half - near <= epsilon && end.half - far <= epsilon) return;
	const stone = paint(ink.stone);
	quad(record, band(start, end, [-start.half, -near], [-end.half, -far]), top, stone, true);
	quad(record, band(start, end, [near, start.half], [far, end.half]), top, stone, true);
}

function rails(record: Triangles, pair: BridgeSection[], base: number[], span: number): void {
	const cap = pair.map(({ at }, i) => base[i] + curb.height * taper(at, span));
	if (cap.every((height, i) => height <= base[i] + epsilon)) return;
	for (const sign of [-1, 1]) {
		const ring = pair.map((section, i) => {
			const inner = sign > 0 === i < 2;
			const margin = Math.min(curb.width, section.half / 2) * taper(section.at, span);
			return offset(section, sign * (section.half - (inner ? margin : 0)));
		});
		walls(record, ring, base, cap, railEdges, concrete);
		quad(record, ring, cap, concrete, true);
	}
}

function band(start: BridgeSection, end: BridgeSection, near: Side, far: Side): Ring {
	return [offset(start, near[0]), offset(end, far[0]), offset(end, far[1]), offset(start, near[1])];
}

function pier(record: Triangles, surface: TerrainSurface, deck: BridgeDeck, at: number): void {
	const i = deck.sections.findIndex((section) => section.at >= at);
	const first = deck.sections[i - 1];
	const last = deck.sections[i];
	const fraction = (at - first.at) / (last.at - first.at);
	const [x, z] = mix(first.point, last.point, fraction);
	const normal = mix(first.normal, last.normal, fraction);
	const low = surface.sample(x, z).height;
	const high = deckHeight(deck, at) - slab.thickness;
	if (low >= high) return;
	const half = Math.min(support.halfWidth, deck.width / 4);
	const face = (shift: number): BridgeSection => ({
		point: [x + shift * normal[1], z - shift * normal[0]],
		normal,
		at,
		half
	});
	const ring = band(face(-support.depth), face(support.depth), [-half, half], [-half, half]);
	const bottom = ring.map(() => low - support.foundation);
	const ceiling = ring.map(() => high);
	prism(record, ring, bottom, ceiling, wall, wall);
}

function abutment(
	record: Triangles,
	surface: TerrainSurface,
	foot: BridgeSection,
	next: BridgeSection,
	height: number
): void {
	const fraction = Math.min(1, support.abutment / Math.abs(foot.at - next.at));
	const inside = { ...foot, point: mix(foot.point, next.point, fraction) };
	const { half } = foot;
	const span = [-half, half] as const;
	const ring = foot.at < next.at ? band(foot, inside, span, span) : band(inside, foot, span, span);
	const ground = ring.map((point) => surface.sample(...point).height);
	if (height - Math.min(...ground) <= slab.thickness) return;
	const bottom = ground.map((y) => y - slab.thickness);
	const ceiling = ground.map(() => height - slab.thickness / 2);
	prism(record, ring, bottom, ceiling, concrete, wall);
}

function prism(
	record: Triangles,
	ring: Ring,
	low: number[],
	high: number[],
	top: number[] | number,
	side: number
): void {
	walls(record, ring, low, high, boxEdges, side);
	quad(record, ring, high, top, true);
	quad(record, ring, low, side, false);
}

function walls(
	record: Triangles,
	ring: Ring,
	low: number[],
	high: number[],
	edges: readonly Side[],
	paint: number
): void {
	const put = (i: number, layer: number[]) => {
		record.positions.push(ring[i][0], layer[i], ring[i][1]);
		record.paint.push(paint);
	};
	for (const [i, j] of edges) {
		put(i, low);
		put(i, high);
		put(j, high);
		put(i, low);
		put(j, high);
		put(j, low);
	}
}

function quad(
	record: Triangles,
	ring: Ring,
	layer: number[],
	paint: number | number[],
	up: boolean
): void {
	for (const i of up ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
		record.positions.push(ring[i][0], layer[i], ring[i][1]);
		record.paint.push(typeof paint === 'number' ? paint : paint[i]);
	}
}
