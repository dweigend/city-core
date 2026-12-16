/** Joins selected ribbons to fixed hubs and caps only the strips affected by a width edit. */

import type { Street } from '../sim/paths/street-graph.ts';
import type { StreetWidth } from '../sim/paths/street-widths.ts';
import type { FlowView } from './flow-view.ts';
import { endIndex, fitRamps, type WalkLayout } from './ramp-walks.ts';
import { attachMouth, type Hub, type Mouth, ribbonHubs } from './ribbon-hubs.ts';
import { prune, ribbonLimit, selectRibbons } from './ribbon-selection.ts';

/** Endpoints and original widths of one marked walk. */
export interface Run {
	readonly start: Mouth;
	readonly end: Mouth;
	readonly joins: readonly [Hub, Hub];
	readonly code: number;
	readonly first: number;
	readonly last: number;
}

/** A8 structural layout. A scoped street edit keeps all unrelated junctions fixed. */
export class RibbonRuns {
	readonly hubs: readonly Hub[];
	readonly runs = new Map<Street, Run>();

	/** Builds the original markings once before applying local width caps. */
	constructor(view: FlowView) {
		const chosen = selectRibbons(view);
		const hubs = ribbonHubs(view, chosen);
		const layout: WalkLayout = { chosen, hubs, ends: new Map(), held: new Set() };
		fitRamps(view.bridgeheads, layout);
		prune(view, chosen, layout.held);
		this.hubs = hubs;
		for (const [edge, band] of chosen) this.runs.set(edge, join(edge, band.code, layout));
		for (const index of view.plan.changed) this.resize(view, index);
	}

	/** Caps a single street or restores the widths captured before the first edit. */
	resize(view: FlowView, index: number): void {
		const run = this.runs.get(view.network.edges[index]);
		if (!run) return;
		const width: StreetWidth = view.widths[index];
		const limit = width === view.original.widths[index] ? Infinity : ribbonLimit(width);
		run.start.half = Math.min(limit, run.first);
		run.end.half = Math.min(limit, run.last);
	}
}

function join(edge: Street, code: number, { ends, hubs }: WalkLayout): Run {
	const near = ends.get(endIndex(edge, edge.from));
	const far = ends.get(endIndex(edge, edge.to));
	const from = near?.hub ?? hubs[edge.from.index];
	const to = far?.hub ?? hubs[edge.to.index];
	const start = near?.mouth ?? attachMouth(from, far?.mouth ?? to);
	const end = far?.mouth ?? attachMouth(to, start);
	return { start, end, code, joins: [from, to], first: start.half, last: end.half };
}
