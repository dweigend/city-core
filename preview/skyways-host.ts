/** Virtual module `skyways-host`: routes trips and adjusts Skyways demand without coordinates. */

import {
	type LinkLoad,
	type LinkReason,
	type LinkReport,
	type LinkRequest,
	type PortRef,
	rng,
	type SkywayTopology,
	type UnitRef
} from '#lib';
import {
	type PortPair,
	pairKey,
	pairPorts,
	rankUnitPairs,
	type UnitPair
} from './skyways-proposals.ts';
import {
	buildTransitGraph,
	findRoute,
	floorNode,
	type TransitGraph,
	topFloor
} from './skyways-transit.ts';

/** Inputs for the live Skyways layer and the travel metrics of one step. */
export interface SkywayHostTick {
	/** Completed steps since construction or the last reset. */
	readonly tick: number;
	/** All current links, including those that still wait for a report. */
	readonly requests: readonly LinkRequest[];
	/** One live load per built link. */
	readonly loads: readonly LinkLoad[];
	/** True when `requests` differ from the last step. Otherwise only `loads` need an update. */
	readonly requestsChanged: boolean;
	/** Trips that found a route. */
	readonly trips: number;
	/** Routed trips that used at least one skyway. */
	readonly skywayTrips: number;
	/** Mean weighted route length in meters, or zero without trips. */
	readonly meanDistance: number;
}

interface HostLink {
	readonly key: string;
	readonly from: PortRef;
	readonly to: PortRef;
	width: number;
	length: number;
	built: boolean;
	flow: number;
}

/** Trips and links per step, steps between revisions, and deck widths and lengths in meters. */
export const defaults = {
	trips: 48,
	maxLinks: 20,
	proposalsPerStep: 12,
	revisionInterval: 3,
	width: 2.4,
	maxWidth: 4.2,
	widthStep: 0.6,
	capacityPerMeter: 8,
	widenAt: 0.78,
	pendingLength: 20
} as const;

/** Rejections that no later step can resolve, so the port pair is not proposed again. */
const permanentReasons: ReadonlySet<LinkReason | undefined> = new Set<LinkReason>([
	'water',
	'building',
	'terrain',
	'street-clearance',
	'grade',
	'span',
	'needs-core'
]);

/** Deterministic host that turns `topology` and planner reports into requests and live loads. */
export class SkywayHost {
	/** Multiplier on the trips per step. */
	demand = 1;
	private readonly unitPairs: readonly UnitPair[];
	private readonly links = new Map<string, HostLink>();
	private readonly rejected = new Set<string>();
	private random: () => number;
	private tick = 0;
	private nextPair = 0;
	private nextLink = 1;

	/** Ranks the unit pairs once. The seed fixes the whole trip sequence. */
	constructor(
		private readonly topology: SkywayTopology,
		private readonly seed: number
	) {
		this.unitPairs = rankUnitPairs(topology);
		this.random = rng(seed, 'trips');
	}

	/** Drops all links and restarts the trip sequence. `demand` keeps its value. */
	reset(): void {
		this.links.clear();
		this.rejected.clear();
		this.random = rng(this.seed, 'trips');
		this.tick = this.nextPair = 0;
		this.nextLink = 1;
	}

	/** Reads the planner's reports, routes one batch of trips and revises the links. */
	step(reports: readonly LinkReport[]): SkywayHostTick {
		this.tick++;
		const removed = this.readReports(reports);
		const travel = this.routeTrips(buildTransitGraph(this.topology, this.links.values()));
		const loads = this.measureLoads();
		const due = this.tick === 1 || this.tick % defaults.revisionInterval === 0;
		const revised = due && this.reviseLinks(loads.length);
		const requests = [...this.links.values()].map(({ key, from, to, width }) => {
			return { key, from: from.key, to: to.key, width };
		});
		return { tick: this.tick, requests, loads, requestsChanged: removed || revised, ...travel };
	}

	private readReports(reports: readonly LinkReport[]): boolean {
		let removed = false;
		for (const { key, feasible, length, reason } of reports) {
			const link = this.links.get(key);
			if (!link) continue;
			link.built = feasible;
			link.length = length ?? defaults.pendingLength;
			if (feasible) continue;
			if (permanentReasons.has(reason)) this.rejected.add(pairKey(link.from.key, link.to.key));
			this.links.delete(key);
			removed = true;
		}
		return removed;
	}

	private routeTrips(graph: TransitGraph) {
		for (const link of this.links.values()) link.flow = 0;
		const { units } = this.topology;
		const pick = () => units[Math.floor(this.random() * units.length)];
		let [trips, skywayTrips, distance] = [0, 0, 0];
		const attempts = units.length < 2 ? 0 : Math.round(defaults.trips * this.demand);
		for (let i = 0; i < attempts; i++) {
			const [origin, goal] = [pick(), pick()];
			if (origin === goal) continue;
			const route = findRoute(graph, topNode(origin), topNode(goal));
			if (!route) continue;
			trips++;
			distance += route.cost;
			if (route.links.length) skywayTrips++;
			for (const key of route.links) this.countTrip(key);
		}
		return { trips, skywayTrips, meanDistance: trips ? distance / trips : 0 };
	}

	private countTrip(key: string): void {
		const link = this.links.get(key);
		if (link) link.flow++;
	}

	/** Loads swell and ebb over the steps, like rush hours. */
	private measureLoads(): LinkLoad[] {
		const wave = 0.85 + 0.3 * Math.sin(this.tick * 0.55);
		const built = [...this.links.values()].filter((link) => link.built);
		return built.map(({ key, flow, width }) => {
			const capacity = Math.round(width * defaults.capacityPerMeter);
			return { key, flow, capacity, used: Math.min(capacity, Math.round((flow * 2 + 2) * wave)) };
		});
	}

	private reviseLinks(builtLinks: number): boolean {
		const widened = this.widenCongested();
		if (builtLinks >= defaults.maxLinks) return widened;
		return this.proposeLinks() || widened;
	}

	private widenCongested(): boolean {
		const { maxWidth, widenAt, capacityPerMeter, widthStep } = defaults;
		const congested = [...this.links.values()].filter(({ built, width, flow }) => {
			return built && width < maxWidth && flow >= widenAt * width * capacityPerMeter;
		});
		for (const link of congested) link.width = Math.min(maxWidth, link.width + widthStep);
		return congested.length > 0;
	}

	/** Walks on through the ranked pairs, so every revision tries another part of the city. */
	private proposeLinks(): boolean {
		const { unitPairs, nextPair, rejected } = this;
		if (!unitPairs.length) return false;
		const links = [...this.links.values()];
		const linked = new Set(links.map(({ from, to }) => pairKey(from.unit, to.unit)));
		const busy = new Set(links.flatMap(({ from, to }) => [from.key, to.key]));
		const limit = Math.min(defaults.proposalsPerStep, defaults.maxLinks - links.length);
		const proposals: PortPair[] = [];
		for (let i = 0; i < unitPairs.length && proposals.length < limit; i++) {
			const pair = unitPairs[(nextPair + i) % unitPairs.length];
			if (linked.has(pairKey(pair[0].key, pair[1].key))) continue;
			proposals.push(...pairPorts(pair, busy, rejected).slice(0, limit - proposals.length));
		}
		for (const [from, to] of proposals) this.addLink(from, to);
		this.nextPair = (nextPair + defaults.revisionInterval) % unitPairs.length;
		return proposals.length > 0;
	}

	private addLink(from: PortRef, to: PortRef): void {
		const { width, pendingLength: length } = defaults;
		const key = `live-${this.nextLink++}`;
		this.links.set(key, { key, from, to, width, length, built: false, flow: 0 });
	}
}

function topNode(unit: UnitRef): string {
	return floorNode(unit.key, topFloor(unit));
}
