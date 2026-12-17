/**
 * Coordinate-free closed-loop host simulation for /lab/skyways-live (PR 6).
 * Reads ONLY SkywayTopology (UnitRef[] + GroundLink[]) and LinkReport[] — zero coordinates or meshes.
 */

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
	readonly tick: number;
	readonly requests: readonly LinkRequest[];
	readonly loads: readonly LinkLoad[];
	readonly structureChanged: boolean;
	readonly tripsRouted: number;
	readonly skyTrips: number;
	readonly meanDist: number;
	readonly activeLinks: number;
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

const cfg = {
	tripsPerTick: 48,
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

	constructor(topology: SkywayTopology, seed = 42) {
		this.topology = topology;
		this.seed = seed >>> 0;
		this.rng = mulberry32(this.seed);
		this.candidatePairs = rankCandidatePairs(topology);
	}

	get tick(): number {
		return this.tickCount;
	}

	setDemandScale(scale: number): void {
		this.demandScale = Math.max(0.25, Math.min(3, scale));
	}

	/** Resets all state to tick 0 for exact deterministic replay. */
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
		const graph = buildTransitGraph(this.topology, this.links.values(), cfg.verticalCost);
		const { tripsRouted, skyTrips, meanDist } = this.routeTrips(graph);
		const loads = this.emitLoads();
		const added =
			this.tickCount === 1 || this.tickCount % cfg.requestStride === 0
				? this.evolveRequests()
				: false;
		const requests = this.emitRequests();
		const activeLinks = [...this.links.values()].filter((l) => l.built).length;
		return {
			tick: this.tickCount,
			requests,
			loads,
			structureChanged: pruned || added,
			tripsRouted,
			skyTrips,
			meanDist,
			activeLinks,
			rejectedPermanent: this.bannedPairs.size
		};
	}

	private applyReports(reports: readonly LinkReport[]): boolean {
		let changed = false;
		for (const rep of reports) {
			const link = this.links.get(rep.key);
			if (!link) continue;
			if (rep.feasible) {
				link.built = true;
				link.length = rep.length ?? 20;
				continue;
			}
			if (rep.reason && permanentReasons.has(rep.reason)) {
				this.bannedPairs.add(pairKey(link.from.key, link.to.key));
			}
			this.links.delete(rep.key);
			changed = true;
		}
		return changed;
	}

	private routeTrips(adj: Map<string, LiveGraphEdge[]>) {
		for (const link of this.links.values()) link.flow = 0;
		const units = this.topology.units;
		if (units.length < 2) return { tripsRouted: 0, skyTrips: 0, meanDist: 0 };
		const total = Math.round(cfg.tripsPerTick * this.demandScale);
		let [skyTrips, distSum, routed] = [0, 0, 0];
		for (let i = 0; i < total; i++) {
			const uA = units[Math.floor(this.rng() * units.length)];
			const uB = units[Math.floor(this.rng() * units.length)];
			if (uA.key === uB.key) continue;
			const res = shortestPath(adj, nodeId(uA.key, topLevel(uA)), nodeId(uB.key, topLevel(uB)));
			if (!res) continue;
			routed++;
			distSum += res.cost;
			if (res.skyKeys.length) skyTrips++;
			res.skyKeys.forEach((k) => {
				const link = this.links.get(k);
				if (link) link.flow += 1;
			});
		}
		return { tripsRouted: routed, skyTrips, meanDist: routed ? distSum / routed : 0 };
	}

	private evolveRequests(): boolean {
		let changed = this.widenCongested();
		const builtCount = [...this.links.values()].filter((l) => l.built).length;
		if (builtCount >= cfg.maxLinks || !this.candidatePairs.length) return changed;
		const linkedUnits = new Set(
			[...this.links.values()].map((l) => pairKey(l.from.unit, l.to.unit))
		);
		let added = 0;
		for (let i = 0; i < this.candidatePairs.length && added < 12; i++) {
			const [uA, uB] = this.candidatePairs[(this.pairCursor + i) % this.candidatePairs.length];
			if (linkedUnits.has(pairKey(uA.key, uB.key))) continue;
			const pairs = pickPortPairs(uA, uB, this.bannedPairs, this.links.values(), 4);
			for (const [from, to] of pairs) {
				const key = `live-${this.nextId++}`;
				this.links.set(key, {
					key,
					from,
					to,
					width: cfg.baseWidth,
					built: false,
					length: 20,
					flow: 0
				});
				added++;
				changed = true;
			}
		}
		this.pairCursor = (this.pairCursor + 3) % this.candidatePairs.length;
		return changed;
	}

	private widenCongested(): boolean {
		let changed = false;
		for (const l of this.links.values()) {
			if (!l.built || l.flow / (l.width * cfg.capPerMeter) < cfg.widenAt || l.width >= cfg.maxWidth)
				continue;
			l.width = Math.min(cfg.maxWidth, +(l.width + 0.6).toFixed(1));
			changed = true;
		}
		return changed;
	}

	private emitRequests(): readonly LinkRequest[] {
		return Object.freeze(
			[...this.links.values()].map((l) =>
				Object.freeze({ key: l.key, from: l.from.key, to: l.to.key, width: l.width })
			)
		);
	}

	private emitLoads(): readonly LinkLoad[] {
		const wave = 0.85 + 0.3 * Math.sin(this.tickCount * 0.55);
		const out: LinkLoad[] = [];
		for (const l of this.links.values()) {
			if (!l.built) continue;
			const capacity = Math.round(l.width * cfg.capPerMeter);
			const used = Math.min(capacity, Math.round((l.flow * 2 + 2) * wave));
			out.push(Object.freeze({ key: l.key, flow: l.flow, capacity, used }));
		}
		return Object.freeze(out);
	}
}
