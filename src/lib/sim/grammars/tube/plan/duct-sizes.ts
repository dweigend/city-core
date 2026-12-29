/** Sizes parallel tubes from a catalog, so that cross-sections add up with the flow. */

import type { ServiceRun } from './service-runs.ts';

/** Sizes of one network. */
export interface DuctSizes {
	/** Section in square meters of squared radius per unit of flow. */
	readonly section: number;
	/** The radii that ducts are made in, in meters. */
	readonly catalog: readonly number[];
}

/** Parallel tubes of one run. */
export interface RunSection {
	readonly count: number;
	/** Radius of each tube behind every node in meters. */
	readonly radii: readonly number[];
}

/** Catalog radii in meters at `tubeScale = 1`. */
const CATALOG = [0.11, 0.16, 0.23, 0.32, 0.45] as const;
/** Squared radius in square meters per square meter of served floor. */
const SECTION = 0.00022;
/** Flow that one duct carries before its trunk splits into a bundle, in equivalent square meters. */
const DUCT_FLOW = 170;
/** Distance between the axes of parallel tubes in radii. */
export const TUBE_PITCH = 2.2;
const MAX_TUBES = 4;

/** Catalog for ducts behind a frame; its three smallest radii always fit. */
export function ductSizes(tubeScale: number, limit: number): DuctSizes {
	const scale = Math.min(tubeScale, limit / CATALOG[2]);
	const catalog = CATALOG.map((radius) => radius * scale).filter((r) => r <= limit + 1e-9);
	return { section: SECTION * tubeScale ** 2, catalog };
}

/** Shrinks the section of a network until a run fits into one lane of `width` meters. */
export function fitSizes(sizes: DuctSizes, run: ServiceRun, width: number): DuctSizes {
	const capacity = Math.max(...bundles(sizes, width).map(({ area }) => area));
	return { ...sizes, section: Math.min(sizes.section, capacity / Math.max(endFlow(run), 1e-6)) };
}

/**
 * Tubes of a run: one per `DUCT_FLOW`, or fewer thicker ones where the lane is too narrow for the
 * needed section. Every radius is the next larger catalog size for its share of the flow.
 */
export function runSection(run: ServiceRun, sizes: DuctSizes, width: number): RunSection {
	const { section, catalog } = sizes;
	const flow = endFlow(run);
	const wanted = Math.max(1, Math.ceil(flow / DUCT_FLOW));
	const fitting = bundles(sizes, width).filter(({ area }) => area >= section * flow - 1e-6);
	const bundle = fitting.findLast(({ count }) => count <= wanted) ?? fitting[0];
	const radii = run.flows.map((share) => {
		const radius = Math.sqrt((section * share) / bundle.count);
		return catalog.find((size) => size >= radius - 1e-6) ?? bundle.radius;
	});
	return { count: bundle.count, radii };
}

/** Width of parallel tubes over their outer walls in meters. */
export function sectionWidth({ count, radii }: RunSection): number {
	return widthOf(count, radii[radii.length - 1]);
}

/** Flow at the end of a run in equivalent square meters. */
export function endFlow({ flows }: ServiceRun): number {
	return flows[flows.length - 1];
}

/** Every bundle that fits into a lane with its thickest tubes and total squared radius. */
function bundles({ catalog }: DuctSizes, width: number) {
	return Array.from({ length: MAX_TUBES }, (_, i) => {
		const count = i + 1;
		const radius = catalog.findLast((size) => widthOf(count, size) <= width) ?? 0;
		return { count, radius, area: count * radius ** 2 };
	}).filter(({ count, radius }) => count === 1 || radius > 0);
}

function widthOf(count: number, radius: number): number {
	return ((count - 1) * TUBE_PITCH + 2) * radius;
}
