/** Builds a structural bridge batch with a raised inlay, tapered curbs, piers and abutments. */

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

const curb = { height: 0.7, width: 0.14, lift: 0.02 };
const support = { spacing: 24, depth: 0.35, halfWidth: 1.1, foundation: 0.5, abutment: 0.45 };
const concrete = pigment(0xf8f2e4);
const wall = pigment(0xbfc2c5);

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
		const bed = top.map((height) => height - slab.thickness);
		prism(record, strip(start, end, start.half, end.half), bed, top, paint(ink.stone), wall);
		const path = strip(start, end, inlay(start), inlay(end));
		prism(
			record,
			path,
			top,
			top.map((height) => height + curb.lift),
			paint(ink.major),
			concrete
		);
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
	const material = new MeshStandardNodeMaterial({ flatShading: true, roughness: 1, fog: false });
	const paint = attribute('paint', 'vec4');
	material.colorNode = paint.a.lessThan(0.5).select(paving.deck(paint.rgb), paint.rgb);
	return material;
}

function inlayWidth(view: FlowView, deck: BridgeDeck) {
	const clear = Math.max(deck.width / 2 - curb.width, deck.width / 4);
	const width = (foot: BridgeSection) => {
		if (foot.street === undefined) return clear;
		if (view.bridgeheads.some((head) => head.seat === foot && head.low)) return foot.half;
		const flow = view.network.edges[foot.street].flow;
		const desired = majorHalfWidth(flow);
		return Math.min(foot.half, desired, ribbonLimit(view.widths[foot.street]));
	};
	const start = width(deck.sections[0]);
	const end = width(deck.sections[deck.sections.length - 1]);
	return ({ at }: BridgeSection) => {
		const half = at < ramp ? start : end;
		return half + (clear - half) * taper(at, deck.span);
	};
}

function rails(record: Triangles, pair: BridgeSection[], base: number[], span: number): void {
	const cap = pair.map(({ at }, i) => base[i] + curb.height * taper(at, span));
	for (const sign of [-1, 1]) {
		const ring = pair.map((section, i) => {
			const inner = sign > 0 === i < 2;
			const margin = Math.min(curb.width, section.half / 2) * taper(section.at, span);
			return offset(section, sign * (section.half - (inner ? margin : 0)));
		});
		prism(record, ring, base, cap, concrete, concrete);
	}
}

function strip(start: BridgeSection, end: BridgeSection, near: number, far: number): Ring {
	return [offset(start, -near), offset(end, -far), offset(end, far), offset(start, near)];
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
	const ring = strip(face(-support.depth), face(support.depth), half, half);
	prism(
		record,
		ring,
		ring.map(() => low - support.foundation),
		ring.map(() => high),
		wall,
		wall
	);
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
	const ring =
		foot.at < next.at ? strip(foot, inside, half, half) : strip(inside, foot, half, half);
	const ground = ring.map((point) => surface.sample(...point).height);
	if (height - Math.min(...ground) <= slab.thickness) return;
	prism(
		record,
		ring,
		ground.map((y) => y - slab.thickness),
		ground.map(() => height - slab.thickness / 2),
		concrete,
		wall
	);
}

function prism(
	record: Triangles,
	ring: Ring,
	low: number[],
	high: number[],
	top: number[] | number,
	side: number
): void {
	const vertex = (i: number, layer: number[], paint: number | number[]) => {
		record.positions.push(ring[i][0], layer[i], ring[i][1]);
		record.paint.push(typeof paint === 'number' ? paint : paint[i]);
	};
	for (const [i, j] of [
		[0, 1],
		[1, 2],
		[2, 3],
		[3, 0]
	]) {
		vertex(i, low, side);
		vertex(i, high, side);
		vertex(j, high, side);
		vertex(i, low, side);
		vertex(j, high, side);
		vertex(j, low, side);
	}
	for (const i of [0, 2, 1, 0, 3, 2]) vertex(i, high, top);
	for (const i of [0, 1, 2, 0, 2, 3]) vertex(i, low, side);
}
