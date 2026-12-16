/** Maintains the drawing order and local replacement ranges of a vector pavement mask. */

import type { CityChanges } from '../sim/city/city-snapshot.ts';
import type { Junction } from '../sim/paths/street-graph.ts';
import type { FlowView } from './flow-view.ts';
import { ribbonJunction, streetJunction } from './paving-junctions.ts';
import { cellPaint, footprintCut, landingCut, type Paint } from './paving-triangles.ts';
import { RibbonRuns } from './ribbon-runs.ts';
import { markedStrip, streetStrip } from './street-strip.ts';

/** Draws cells, paving, walks and cutouts in that order. GPU ownership stays with the mask. */
export class Paving {
	readonly records: Paint[];
	readonly walks: RibbonRuns;
	readonly clipped: number;
	private readonly streets: number[] = [];
	private readonly junctions: number[] = [];
	private readonly marks: number;
	/** Cutouts after this boundary can move without changing the order of the paint layers. */
	readonly holes: number;

	/** The first layer establishes coverage even for partially submerged cells. */
	constructor(view: FlowView) {
		this.walks = new RibbonRuns(view);
		const links = view.network.edges.filter((edge) => edge.open && edge.rank !== 'bridge');
		links.sort((first, last) => first.flow - last.flow);
		const nodes = view.network.nodes.filter((node) => node.links.length);
		this.records = view.rings.map((_, cell) => cellPaint(view, cell));
		this.clipped = this.records.length;
		this.marks = links.length + nodes.length;
		for (const edge of links) {
			this.streets[edge.index] = this.records.length;
			this.records.push(streetStrip(view, edge));
		}
		for (const node of nodes) {
			this.junctions[node.index] = this.records.length;
			this.records.push(streetJunction(view, node));
		}
		for (const edge of links) this.records.push(markedStrip(view, edge, this.walks.runs.get(edge)));
		for (const node of nodes) this.records.push(ribbonJunction(node, this.walks.hubs[node.index]));
		for (const head of view.bridgeheads) this.records.push(landingCut(view, head));
		this.holes = this.records.length;
		for (const cell of view.rings.keys()) this.records.push(footprintCut(view, cell));
	}

	/** Replaces each affected cell, street and endpoint once. No update for a dormant override. */
	update(view: FlowView, changes: CityChanges): number[] {
		const indices: number[] = [];
		const nodes = new Set<Junction>();
		const replace = (index: number, paint: Paint) => {
			this.records[index] = paint;
			indices.push(index);
		};
		for (const cell of changes.cells) {
			replace(cell, cellPaint(view, cell));
			replace(this.holes + cell, footprintCut(view, cell));
		}
		for (const index of changes.edges) {
			const edge = view.network.edges[index];
			this.walks.resize(view, index);
			const start = this.streets[index];
			const run = this.walks.runs.get(edge);
			replace(start, streetStrip(view, edge));
			replace(start + this.marks, markedStrip(view, edge, run));
			nodes.add(edge.from);
			nodes.add(edge.to);
			for (const hub of run?.joins ?? []) nodes.add(hub.node);
		}
		for (const node of nodes) {
			const start = this.junctions[node.index];
			replace(start, streetJunction(view, node));
			replace(start + this.marks, ribbonJunction(node, this.walks.hubs[node.index]));
		}
		return indices;
	}
}
