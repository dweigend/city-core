/** Generates deterministic sample LinkRequest[] and LinkLoad[] pairs from City ports for /lab/skyways. */

import type { City, LinkLoad, LinkRequest, Port } from '#lib';

/** Two priority request batches plus initial live flow loads for the Skyways Core lab. */
export interface SampleRequestSet {
	readonly primary: readonly LinkRequest[];
	readonly secondary: readonly LinkRequest[];
	readonly loads: readonly LinkLoad[];
}

/** Picks diverse unit-to-unit facing dry port pairs across elevations plus steep core triggers. */
export function sampleRequests(city: City): SampleRequestSet {
	const ports = city.snapshot.ports.filter(
		(port) =>
			(port.kind === 'door' || port.kind === 'deck' || port.kind === 'roof') && port.level >= 4
	);
	const pairs = collectUnitPairs(ports);
	const primary = pairs.slice(0, 28).map(([a, b], i) => ({
		key: `pri-${i}`,
		from: a.key,
		to: b.key
	}));
	const secondaryBase = pairs.slice(28, 60).map(([a, b], i) => ({
		key: `sec-${i}`,
		from: a.key,
		to: b.key
	}));
	const steep = pickSteepPairs(ports, 4);
	const secondary: LinkRequest[] = [...secondaryBase, ...steep];
	const loads: LinkLoad[] = [...primary, ...secondaryBase].map((req, i) => ({
		key: req.key,
		flow: 10 + ((i * 7) % 36),
		capacity: 40,
		used: 5 + ((i * 11) % 36)
	}));
	return { primary, secondary, loads };
}

function collectUnitPairs(ports: readonly Port[]): [Port, Port][] {
	const byUnit = groupByUnit(ports);
	const units = [...byUnit.keys()];
	const scored: { pair: [Port, Port]; score: number }[] = [];
	for (let i = 0; i < units.length; i++) {
		collectPairsFrom(byUnit.get(units[i]) ?? [], units, i + 1, byUnit, scored);
	}
	scored.sort((a, b) => a.score - b.score);
	return selectDiverse(scored, 64);
}

function collectPairsFrom(
	pa: readonly Port[],
	units: readonly string[],
	startIndex: number,
	byUnit: ReadonlyMap<string, Port[]>,
	scored: { pair: [Port, Port]; score: number }[]
): void {
	for (let j = startIndex; j < units.length; j++) {
		const match = bestBetweenUnits(pa, byUnit.get(units[j]) ?? []);
		if (match) scored.push(match);
	}
}

function groupByUnit(ports: readonly Port[]): Map<string, Port[]> {
	const map = new Map<string, Port[]>();
	for (const port of ports) {
		const list = map.get(port.unit) ?? [];
		list.push(port);
		map.set(port.unit, list);
	}
	return map;
}

function bestBetweenUnits(
	pa: readonly Port[],
	pb: readonly Port[]
): { pair: [Port, Port]; score: number } | undefined {
	let best: { pair: [Port, Port]; score: number } | undefined;
	for (const a of pa) {
		const match = bestPartner(a, pb);
		if (match && (!best || match.score < best.score)) best = match;
	}
	return best;
}

function bestPartner(
	a: Port,
	pb: readonly Port[]
): { pair: [Port, Port]; score: number } | undefined {
	let best: { pair: [Port, Port]; score: number } | undefined;
	for (const b of pb) {
		if (a.landmass !== b.landmass || Math.abs(a.point[1] - b.point[1]) > 1.6) continue;
		const span = Math.hypot(b.point[0] - a.point[0], b.point[2] - a.point[2]);
		if (span < 10 || span > 44) continue;
		const align = facingScore(a, b);
		if (align < 0.55) continue;
		const score = span - align * 12 - a.point[1] * 0.25;
		if (!best || score < best.score) best = { pair: [a, b], score };
	}
	return best;
}

function selectDiverse(
	scored: readonly { pair: [Port, Port]; score: number }[],
	limit: number
): [Port, Port][] {
	const uses = new Map<string, number>();
	const picked: [Port, Port][] = [];
	for (const { pair } of scored) {
		const [a, b] = pair;
		if ((uses.get(a.unit) ?? 0) >= 3 || (uses.get(b.unit) ?? 0) >= 3) continue;
		uses.set(a.unit, (uses.get(a.unit) ?? 0) + 1);
		uses.set(b.unit, (uses.get(b.unit) ?? 0) + 1);
		picked.push(pair);
		if (picked.length >= limit) break;
	}
	return picked;
}

function pickSteepPairs(ports: readonly Port[], limit: number): LinkRequest[] {
	const out: LinkRequest[] = [];
	const used = new Set<string>();
	for (const a of ports) {
		if (out.length >= limit) break;
		if (used.has(a.unit)) continue;
		const partner = ports.find(
			(b) =>
				b.unit !== a.unit &&
				b.landmass === a.landmass &&
				!used.has(b.unit) &&
				Math.abs(b.point[1] - a.point[1]) >= 8 &&
				Math.hypot(b.point[0] - a.point[0], b.point[2] - a.point[2]) < 26 &&
				facingScore(a, b) > 0.45
		);
		if (!partner) continue;
		used.add(a.unit);
		used.add(partner.unit);
		out.push({ key: `core-${out.length}`, from: a.key, to: partner.key });
	}
	return out;
}

function facingScore(a: Port, b: Port): number {
	const dx = b.point[0] - a.point[0];
	const dz = b.point[2] - a.point[2];
	const len = Math.hypot(dx, dz);
	if (len < 1e-4) return -1;
	return Math.min(
		(a.normal[0] * dx + a.normal[2] * dz) / len,
		(b.normal[0] * -dx + b.normal[2] * -dz) / len
	);
}
