/** Builds the grounded rib-cage shell and fits its perforation detail to each LOD budget. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { apertureCost } from '../core/aperture-budget.ts';
import { type AperturePane, aperturePane } from '../core/aperture-pane.ts';
import { writeAperturePanel } from '../core/aperture-panel.ts';
import { type FoldBounds, foldBounds, type WallFrame } from '../core/brutalist-frame.ts';
import { PLINTH, WALL } from '../core/brutalist-patch.ts';
import { wallFrames } from '../core/brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { type DrumFrame, facetPoint } from '../core/drum-shell.ts';
import { closeCurtain } from '../core/fold-roof.ts';
import { type FoldWall, finishFold, flatStations, foldSite } from '../core/fold-site.ts';
import { foldBand, foldRing } from '../core/fold-wall.ts';
import { glazingStyle } from '../core/glazing-seat.ts';
import { planarHoles } from '../core/planar-holes.ts';
import { clipAxis } from '../core/ring-clip.ts';
import {
	arcade,
	type StressField,
	stressField,
	stressRibbons,
	stressSpan
} from './isostatic-field.ts';

type Options = { readonly detail: FacadeLod; readonly stride: number };
type Panel = {
	readonly left: number;
	readonly right: number;
	readonly offset: number;
	readonly panes: readonly AperturePane[];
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
const MID_VERTEX_SHARE = 0.825;

/** Builds the straight or circular isostatic envelope, including its recessed arcade. */
export function buildIsostatic(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const frames = drum ? [drum] : wallFrames(tier);
	const bounds = foldBounds(tier, design);
	const curb = Math.min(0.16, bounds.base * 0.21);
	const { charts, vertices } = fitCharts(frames, bounds, design, curb, lod, tier.seed);
	const opaqueReserve = Math.ceil(vertices * 0.62);
	const glassReserve = lod === 2 ? 0 : Math.ceil(vertices * 0.24);
	const site = foldSite(tier, charts, opaqueReserve, glassReserve);
	const ground = foldRing(site, { y: 0, inset: design.base === 'battered' ? 0.12 : 0 });
	const foot = foldRing(site, { y: curb });
	const top = foldRing(site, { y: bounds.head });
	foldBand(site, [ground, foot], design.base === 'flush' ? WALL : PLINTH);
	for (const [i, chart] of charts.entries()) {
		for (const [j, panel] of chart.panels.entries()) {
			const outer = [foot[i][j], foot[i][j + 1], top[i][j + 1], top[i][j]];
			const project = facetPoint(chart.frame, panel.left, panel.right, panel.offset);
			writeAperturePanel(site.streams, outer, panel.panes, project, chart, lod === 2);
		}
	}
	closeCurtain(site, bounds, ground, top, design, drum);
	const panels = charts.flatMap((chart) => chart.panels);
	const openings = panels.reduce((sum, panel) => sum + panel.panes.length, 0);
	return finishFold(site, bounds, panels.length, openings);
}

function fitCharts(
	frames: readonly WallFrame[],
	bounds: FoldBounds,
	design: TierDesign,
	curb: number,
	lod: FacadeLod,
	seed: number
): { charts: Chart[]; vertices: number } {
	const [verticesLimit, triangleCap] = design.limits;
	const vertexCap = lod === 1 ? verticesLimit * MID_VERTEX_SHARE : verticesLimit;
	const measured = (charts: Chart[]) => {
		const panels = charts.flatMap((chart) => chart.panels);
		const panes = panels.flatMap((panel) => panel.panes);
		const cost = apertureCost(panes, lod === 1);
		const vertices = 116 + 38 * panels.length + cost.vertices;
		const triangles = 100 + 23 * panels.length + cost.triangles;
		return { charts, vertices, triangles };
	};
	const trials = lod === 2 && (frames.length > 4 || frames[0].circle) ? [] : SETTINGS[lod];
	for (const [detail, stride] of trials) {
		const fitted = measured(planCharts(frames, bounds, design, curb, { detail, stride }, seed));
		if (fitted.vertices <= vertexCap && fitted.triangles <= triangleCap) return fitted;
	}
	return measured(planCharts(frames, bounds, design, curb, { detail: 2, stride: Infinity }, seed));
}

function planCharts(
	frames: readonly WallFrame[],
	bounds: FoldBounds,
	design: TierDesign,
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
	design: TierDesign,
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
	const stations = flatStations(frame.width, sectors, pitch);
	const grid = { depth, ...bounds, ...options, stride: Math.floor(options.stride) };
	const panels: Panel[] = [];
	for (let i = 0; i < sectors; i++) {
		const left = stations[i].u;
		const right = stations[i + 1].u;
		const paired = radius ? panels[i - sectors / 2] : undefined;
		const holes =
			paired || frame.party ? [] : apertures(field, design, ribbons, curb, left, right, options);
		const panes = paired?.panes ?? holes.map((ring) => aperturePane(ring, grid));
		panels.push({ left, right, panes, offset: paired ? half : 0 });
	}
	return { frame, stations, pitch, panels, depth };
}

function apertures(
	field: StressField,
	design: TierDesign,
	ribbons: readonly Vector2[][],
	curb: number,
	left: number,
	right: number,
	{ detail, stride }: Options
): Vector2[][] {
	const edge = Math.min(0.06, (right - left) * 0.055);
	const clip = (ring: readonly Vector2[]) =>
		clipAxis(clipAxis(ring, 'x', left + edge, 1), 'x', right - edge, -1);
	const view = clip(stressSpan(field));
	const holes =
		stride === Infinity
			? planarHoles(view, ribbons)
					.sort((a, b) => b.length - a.length)
					.slice(0, 1)
			: planarHoles(view, ribbons);
	if (design.base === 'battered' || design.base === 'flush') return holes;
	const arch = clip(arcade(field, curb, design.base === 'piers', detail));
	if (arch.length >= 3) holes.push(arch);
	return holes;
}
