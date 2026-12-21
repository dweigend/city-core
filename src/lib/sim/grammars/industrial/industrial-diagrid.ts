/** Mirror-symmetric diagrid legs that follow the local wall width up tapered and curved tiers. */

import type { TierComponents } from './industrial-bands.ts';
import { section } from './industrial-sections.ts';
import { RIB_BACK, type StructureSpec } from './industrial-structure-spec.ts';
import { edgeSection, type MemberSection } from './industrial-sweeps.ts';
import { bayCount, edgeWidth, groupedBays, type TierLattice } from './industrial-topology.ts';

/** One leg from its foot to its head in edge fractions, over the elevations of its storey. */
interface DiagridLeg {
	readonly from: number;
	readonly to: number;
	readonly bottom: number;
	readonly top: number;
}

/** Narrowest cell in meters. Smaller bays merge evenly toward an apex. */
const MIN_CELL = 1.2;
/** Narrowest wall that still separates two legs from the corner piers. */
const MIN_WALL = 0.8;
/** Flattest rise of a leg per meter of run. Lower storeys stay free of legs. */
const MIN_SLOPE = 0.6;
const LEG_DEPTH = 0.6;

/** Emits Λ cells per storey, inverted to V on alternate storeys so that legs share nodes. */
export function emitDiagrid(
	{ tier, members }: TierComponents,
	edge: number,
	levels: readonly number[],
	spec: StructureSpec,
	bayWidth: number
): void {
	const bays = bayCount(edgeWidth(tier.reference, edge), bayWidth);
	for (let storey = 1; storey < tier.storeys.length; storey++) {
		const [bottom, top] = [tier.storeys[storey - 1], tier.storeys[storey]];
		const widths = [bottom, top].map((y) => section(tier, edge, y).width);
		const cells = groupedBays(bays, Math.min(...widths), MIN_CELL);
		const run = Math.max(...widths) / cells / 2;
		if (Math.min(...widths) < MIN_WALL || top - bottom < run * MIN_SLOPE) continue;
		const stations = levels.filter((y) => y >= bottom && y <= top);
		for (const [low, high] of cellLegs(cells)) {
			const [from, to] = storey % 2 ? [low, high] : [high, low];
			const sections = legSections(tier, edge, { from, to, bottom, top }, stations, spec);
			members.anchored(sections, spec.tone);
		}
	}
}

/** Outer and middle edge fractions of both legs of every cell. */
function cellLegs(cells: number): [outer: number, middle: number][] {
	return Array.from({ length: cells }, (_, i): [number, number][] => [
		[i / cells, (i + 0.5) / cells],
		[(i + 1) / cells, (i + 0.5) / cells]
	]).flat();
}

/** Sections of one leg; each end shifts toward the other so that legs meet side by side. */
function legSections(
	tier: TierLattice,
	edge: number,
	{ from, to, bottom, top }: DiagridLeg,
	stations: readonly number[],
	{ mullion, depth }: StructureSpec
): MemberSection[] {
	const span = Math.abs(to - from);
	return stations.map((y) => {
		const { width } = section(tier, edge, y);
		const across = mullion * Math.hypot(1, (span * width) / (top - bottom));
		const t = (y - bottom) / (top - bottom);
		const shift = Math.min(span * 0.45, across / 2 / width) * (1 - 2 * t);
		const u = from + (to - from) * t + Math.sign(to - from) * shift;
		return edgeSection(tier, edge, u, y, [across, RIB_BACK, depth * LEG_DEPTH]);
	});
}
