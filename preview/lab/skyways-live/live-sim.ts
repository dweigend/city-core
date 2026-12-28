/** Routes trips and adjusts Skyways demand using only topology and link reports. */

import type { LinkLoad, LinkReport, LinkRequest, PortRef, SkywayTopology, UnitRef } from '#lib';
import {
	buildTransitGraph,
	type LiveGraphEdge,
	mulberry32,
	nodeId,
	pairKey,
	permanentReasons,
	pickPortPairs,
	rankCandidatePairs,
	shortestPath,
	topLevel
} from './live-graph.ts';

/** Deterministic simulation metrics emitted after every tick. */
export interface LiveTickOutput {
	/** Number of completed steps since the last reset. */
	readonly tick: number;
	/** Current structural requests, including links awaiting a report. */
	readonly requests: readonly LinkRequest[];
	/** One live load per built link, in link insertion order. */
	readonly loads: readonly LinkLoad[];
	/** Send requests along with loads when a link was added, removed or widened. */
	readonly structureChanged: boolean;
	/** Trips with a route between distinct units in this tick. */
	readonly tripsRouted: number;
	/** Routed trips that used at least one skyway. */
	readonly skyTrips: number;
	/** Mean weighted route cost, or zero when no trip found a route. */
	readonly meanDist: number;
	/** Number of links confirmed by the planner. */
	readonly activeLinks: number;
	/** Distinct port pairs excluded from future proposals until reset. */
	readonly rejectedPermanent: number;
}

interface ActiveLink {
	readonly key: string;
	readonly from: PortRef;
	readonly to: PortRef;
	width: number;
	built: boolean;
	length: number;
	flow: number;
}

const settings = {
	tripsPerTick: 48,
	pendingLength: 20,
	baseWidth: 2.4,
	maxWidth: 4.2,
	capPerMeter: 8,
	verticalCost: 6,
	maxLinks: 20,
	requestStride: 3,
	widenAt: 0.78
} as const;

/** Seeded coordinate-free trip & demand host driving Skyways requests and A8 loads. */
export class LiveSkywayHost {
	readonly topology: SkywayTopology;
	private readonly seed: number;
	private rng: () => number;
	private tickCount = 0;
	private demandScale = 1;
	private readonly links = new Map<string, ActiveLink>();
	private readonly bannedPairs = new Set<string>();
	private readonly candidatePairs: readonly (readonly [UnitRef, UnitRef, number])[];
	private pairCursor = 0;
	private nextId = 1;

	/** Ranks the available unit pairs once and seeds the trip sequence. */
	constructor(topology: SkywayTopology, seed: number = 42) {
		this.topology = topology;
		this.seed = seed >>> 0;
		this.rng = mulberry32(this.seed);
		this.candidatePairs = rankCandidatePairs(topology);
	}

	get tick(): number {
		return this.tickCount;
	}

	/** Scales trip attempts per tick, clamped to [0.25, 3]. */
	setDemandScale(scale: number): void {
		this.demandScale = Math.max(0.25, Math.min(3, scale));
	}

	/** Restarts the seeded trip sequence and clears links while retaining the demand scale. */
	reset(): void {
		this.tickCount = 0;
		this.rng = mulberry32(this.seed);
		this.links.clear();
		this.bannedPairs.clear();
		this.pairCursor = 0;
		this.nextId = 1;
	}

	/** Advances one tick: ingests LinkReport[], routes trips, emits A8 LinkLoad[] and LinkRequest[]. */
	step(reports: readonly LinkReport[]): LiveTickOutput {
		this.tickCount++;
		const pruned = this.applyReports(reports);
		const graph = buildTransitGraph(this.topology, this.links.values(), settings.verticalCost);
		const { tripsRouted, skyTrips, meanDist } = this.routeTrips(graph);
		const loads = this.emitLoads();
		const due = this.tickCount === 1 || this.tickCount % settings.requestStride === 0;
		const changed = due && this.evolveRequests(loads.length);
		return {
			tick: this.tickCount,
			requests: this.emitRequests(),
			loads,
			structureChanged: pruned || changed,
			tripsRouted,
			skyTrips,
			meanDist,
			activeLinks: loads.length,
			rejectedPermanent: this.bannedPairs.size
		};
	}

	private applyReports(reports: readonly LinkReport[]): boolean {
		let changed = false;
		for (const report of reports) {
			const link = this.links.get(report.key);
			if (!link) continue;
			if (report.feasible) {
				link.built = true;
				link.length = report.length ?? settings.pendingLength;
				continue;
			}
			if (report.reason && permanentReasons.has(report.reason)) {
				this.bannedPairs.add(pairKey(link.from.key, link.to.key));
			}
			this.links.delete(report.key);
			changed = true;
		}
		return changed;
	}

	private routeTrips(adj: Map<string, LiveGraphEdge[]>) {
		for (const link of this.links.values()) link.flow = 0;
		const units = this.topology.units;
		if (units.length < 2) return { tripsRouted: 0, skyTrips: 0, meanDist: 0 };
		const total = Math.round(settings.tripsPerTick * this.demandScale);
		let [skyTrips, distSum, routed] = [0, 0, 0];
		for (let i = 0; i < total; i++) {
			const origin = units[Math.floor(this.rng() * units.length)];
			const destination = units[Math.floor(this.rng() * units.length)];
			if (origin.key === destination.key) continue;
			const route = shortestPath(adj, topNode(origin), topNode(destination));
			if (!route) continue;
			routed++;
			distSum += route.cost;
			if (route.skyKeys.length) skyTrips++;
			route.skyKeys.forEach((key) => {
				const link = this.links.get(key);
				if (link) link.flow += 1;
			});
		}
		return { tripsRouted: routed, skyTrips, meanDist: routed ? distSum / routed : 0 };
	}

	private evolveRequests(activeLinks: number): boolean {
		let changed = this.widenCongested();
		if (activeLinks >= settings.maxLinks || !this.candidatePairs.length) return changed;
		const linkedUnits = new Set<string>();
		for (const { from, to } of this.links.values()) linkedUnits.add(pairKey(from.unit, to.unit));
		const { baseWidth: width, pendingLength: length } = settings;
		let added = 0;
		for (let i = 0; i < this.candidatePairs.length && added < 12; i++) {
			const [origin, destination] =
				this.candidatePairs[(this.pairCursor + i) % this.candidatePairs.length];
			if (linkedUnits.has(pairKey(origin.key, destination.key))) continue;
			const pairs = pickPortPairs(origin, destination, this.bannedPairs, this.links.values(), 4);
			for (const [from, to] of pairs) {
				const key = `live-${this.nextId++}`;
				this.links.set(key, { key, from, to, width, built: false, length, flow: 0 });
				added++;
				changed = true;
			}
		}
		this.pairCursor = (this.pairCursor + 3) % this.candidatePairs.length;
		return changed;
	}

	private widenCongested(): boolean {
		let changed = false;
		for (const link of this.links.values()) {
			if (!link.built || link.width >= settings.maxWidth) continue;
			if (link.flow / (link.width * settings.capPerMeter) < settings.widenAt) continue;
			link.width = Math.min(settings.maxWidth, +(link.width + 0.6).toFixed(1));
			changed = true;
		}
		return changed;
	}

	private emitRequests(): readonly LinkRequest[] {
		return Object.freeze(
			[...this.links.values()].map((link) =>
				Object.freeze({ key: link.key, from: link.from.key, to: link.to.key, width: link.width })
			)
		);
	}

	private emitLoads(): readonly LinkLoad[] {
		const wave = 0.85 + 0.3 * Math.sin(this.tickCount * 0.55);
		const loads: LinkLoad[] = [];
		for (const link of this.links.values()) {
			if (!link.built) continue;
			const capacity = Math.round(link.width * settings.capPerMeter);
			const used = Math.min(capacity, Math.round((link.flow * 2 + 2) * wave));
			loads.push(Object.freeze({ key: link.key, flow: link.flow, capacity, used }));
		}
		return Object.freeze(loads);
	}
}

function topNode(unit: UnitRef): string {
	return nodeId(unit.key, topLevel(unit));
}
