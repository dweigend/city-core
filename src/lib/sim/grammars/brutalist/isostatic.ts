/** Builds the grounded rib-cage shell and fits its perforation detail to each LOD budget. */
import type { Vector2 } from 'three/src/math/Vector2.js';
import type { Envelope } from '../../envelope/envelope.ts';
import { hashSeed } from '../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { type FoldBounds, foldBounds, type WallFrame, wallFrames } from './brutalist-frame.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { PLINTH } from './brutalist-patch.ts';
import { BRUTALIST_LIMITS } from './brutalist-writer.ts';
import { type DrumFrame, facetPoint } from './drum-shell.ts';
import { closeCurtain, finishFold, foldSite } from './fold-roof.ts';
import { type FoldWall, foldBand, foldRing } from './fold-wall.ts';
import {
	arcade,
	type StressField,
	stressField,
	stressRibbons,
	stressSpan
} from './isostatic-field.ts';
import { clipStressPolygon, stressOpenings } from './isostatic-openings.ts';
import { type StressPane, stressPane, writeStressPanel } from './isostatic-panel.ts';
import { glazingStyle } from './monolith-reveal.ts';

type Options = { readonly detail: FacadeLod; readonly stride: number };
type Panel = {
	readonly left: number;
	readonly right: number;
	readonly offset: number;
	readonly panes: readonly StressPane[];
};
type Chart = FoldWall & { readonly panels: readonly Panel[]; readonly depth: number };
const SETTINGS = [
	[
		[0, 1],
		[0, 2],
		[1, 2],
		[2, 3]
	],
	[
		[1, 1.5],
		[1, 2],
		[1, 3],
		[1, 4],
		[1, 5],
		[1, 7],
		[2, 3]
	],
	[[2, 4]]
] as const;
// Keep the middle tier distinct when LOD 0 already falls back to simplified contours.
const MID_VERTEX_TARGET = 16500;

/** Builds the straight or circular isostatic envelope, including its recessed arcade. */
export function buildIsostatic(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const frames = drum ? [drum] : wallFrames(envelope);
	const bounds = foldBounds(envelope, design);
	const curb = Math.min(0.16, bounds.base * 0.21);
	const { charts, vertices } = fitCharts(frames, bounds, design, curb, lod, envelope.seed);
	const opaqueReserve = Math.ceil(vertices * 0.62);
	const glassReserve = lod === 2 ? 0 : Math.ceil(vertices * 0.24);
	const site = foldSite(envelope, charts, opaqueReserve, glassReserve);
	const ground = foldRing(site, { y: 0, inset: design.base === 'battered' ? 0.12 : 0 });
	const foot = foldRing(site, { y: curb });
	const top = foldRing(site, { y: bounds.head });
	foldBand(site, [ground, foot], PLINTH);
	for (const [i, chart] of charts.entries()) {
		for (const [j, panel] of chart.panels.entries()) {
			const outer = [foot[i][j], foot[i][j + 1], top[i][j + 1], top[i][j]];
			const project = facetPoint(chart.frame, panel.left, panel.right, panel.offset);
			writeStressPanel(site.streams, outer, panel.panes, project, chart, lod === 2);
		}
	}
	closeCurtain(site, bounds, ground, top, design.cores, drum);
	const panels = charts.flatMap((chart) => chart.panels);
	const openings = panels.reduce((sum, panel) => sum + panel.panes.length, 0);
	return finishFold(site, bounds, lod, panels.length, openings);
}

function fitCharts(
	frames: readonly WallFrame[],
	bounds: FoldBounds,
	design: BrutalistParams,
	curb: number,
	lod: FacadeLod,
	seed: number
): { charts: Chart[]; vertices: number } {
	const [verticesLimit, triangleCap] = BRUTALIST_LIMITS[lod];
	const vertexCap = lod === 1 ? MID_VERTEX_TARGET : verticesLimit;
	const cost = (charts: Chart[]) => {
		const panels = charts.flatMap((chart) => chart.panels);
		const panes = panels.flatMap((panel) => panel.panes);
		const edges = panes.reduce((sum, pane) => sum + pane.rim.length, 0);
		const cuts = panes.reduce(
			(sum, { cuts }) => cuts.reduce((count, edge) => count + edge.length, sum),
			0
		);
		const bevel = panes.reduce((sum, pane) => sum + (pane.bevel ? pane.rim.length : 0), 0);
		const tiles = panes.flatMap((pane) => pane.tiles);
		const tileVertices = tiles.reduce((sum, tile) => sum + tile.ring.length, 0);
		// Allow extra panel stations when Earcut skips a collinear point.
		const panelVertices = lod === 1 ? edges + 2 * panes.length : 2 * edges;
		const vertices =
			116 + 38 * panels.length + panelVertices + 4 * (edges + bevel) + cuts + tileVertices;
		const revealTriangles = lod === 1 ? 2 * (edges + panes.length) : 6 * edges + 4 * bevel;
		const triangles =
			100 + 23 * panels.length + edges + revealTriangles + cuts + tileVertices - 2 * tiles.length;
		return { charts, vertices, triangles };
	};
	const trials = lod === 2 && (frames.length > 4 || frames[0].circle) ? [] : SETTINGS[lod];
	for (const [detail, stride] of trials) {
		const fitted = cost(planCharts(frames, bounds, design, curb, { detail, stride }, seed));
		if (fitted.vertices <= vertexCap && fitted.triangles <= triangleCap) return fitted;
	}
	return cost(planCharts(frames, bounds, design, curb, { detail: 2, stride: Infinity }, seed));
}

function planCharts(
	frames: readonly WallFrame[],
	bounds: FoldBounds,
	design: BrutalistParams,
	curb: number,
	options: Options,
	seed: number
): Chart[] {
	const cache = new Map<string, Omit<Chart, 'glass'>>();
	return frames.map((frame) => {
		const key = `${frame.width}/${frame.clearance}/${frame.party}`;
		const plan = cache.get(key) ?? chart(frame, bounds, design, curb, options);
		cache.set(key, plan);
		return { ...plan, frame, glass: glazingStyle(1.65, hashSeed(seed, 'isostatic', frame.key)) };
	});
}

function chart(
	frame: WallFrame,
	bounds: FoldBounds,
	design: BrutalistParams,
	curb: number,
	options: Options
): Omit<Chart, 'glass'> {
	const radius = frame.circle?.radius;
	const sectors = radius ? [28, 20, 12][options.detail] : 1;
	const half = radius ? frame.width / 2 : frame.width;
	const field = stressField(half, bounds, design, radius);
	const spacing = (bounds.floor * design.order * design.bay * [1, 1.65, 1.6][options.detail]) / 5.4;
	const max = [12, 8, 1][options.detail];
	const count = Math.max(
		1,
		Math.min(max, Math.round((bounds.head - field.foot) / (spacing * options.stride)))
	);
	const ribbons = frame.party ? [] : stressRibbons(field, count, options.detail);
	const depth = Math.min(design.depth, frame.clearance * 0.18, frame.width * 0.19);
	const pitch = frame.width / sectors;
	const stations = Array.from({ length: sectors + 1 }, (_, i) => ({
		u: i === sectors ? frame.width : i * pitch,
		fold: 0
	}));
	const grid = { depth, ...bounds, ...options, stride: Math.floor(options.stride) };
	const panels: Panel[] = [];
	for (let i = 0; i < sectors; i++) {
		const left = stations[i].u;
		const right = stations[i + 1].u;
		const paired = radius ? panels[i - sectors / 2] : undefined;
		const holes =
			paired || frame.party ? [] : apertures(field, design, ribbons, curb, left, right, options);
		const panes = paired?.panes ?? holes.map((ring) => stressPane(ring, grid));
		panels.push({ left, right, panes, offset: paired ? half : 0 });
	}
	return { frame, stations, pitch, panels, depth };
}

function apertures(
	field: StressField,
	design: BrutalistParams,
	ribbons: readonly Vector2[][],
	curb: number,
	left: number,
	right: number,
	{ detail, stride }: Options
): Vector2[][] {
	const edge = Math.min(0.06, (right - left) * 0.055);
	const clip = (ring: readonly Vector2[]) =>
		clipStressPolygon(clipStressPolygon(ring, 'x', left + edge, 1), 'x', right - edge, -1);
	const view = clip(stressSpan(field));
	const holes =
		stride === Infinity
			? stressOpenings(view, ribbons)
					.sort((a, b) => b.length - a.length)
					.slice(0, 1)
			: stressOpenings(view, ribbons);
	if (design.base === 'battered') return holes;
	const arch = clip(arcade(field, curb, design.base === 'piers', detail));
	if (arch.length >= 3) holes.push(arch);
	return holes;
}
