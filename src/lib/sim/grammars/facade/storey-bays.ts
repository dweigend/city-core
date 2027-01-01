/** Storey grids, storey groups and structural bays, on straight walls and around drums. */

/** Horizontal band in tier-local meters. */
export interface StoreyBand {
	readonly index: number;
	readonly y0: number;
	readonly y1: number;
	readonly height: number;
	/** Position between the first (`0`) and the last (`1`) band. */
	readonly t: number;
	/** Whether the band is tall enough for a window. */
	readonly isGlazed: boolean;
}

/** Consecutive storeys that share one arch, tree, loggia or diagrid module. */
export interface StoreyGroup extends StoreyBand {
	readonly storeys: readonly StoreyBand[];
}

/** Structural bay. On a drum it may span several facets and start or end outside this wall. */
export interface BaySpan {
	/** Stable name within the tier, equal on every facet that shows the bay. */
	readonly key: string;
	/** Position along the wall, or around the whole drum. */
	readonly index: number;
	readonly x0: number;
	readonly x1: number;
	readonly width: number;
	/** Center in meters along the wall. */
	readonly x: number;
	/** False on the further facets of a shared bay, so that counts stay correct. */
	readonly isOwned: boolean;
}

/** Part of a wall that decides its bays. */
export interface BayHost {
	/** Length in meters. */
	readonly width: number;
	readonly edgeIndex: number;
	/** Equal facets around the drum, or `1` for a straight wall. */
	readonly facets: number;
}

/** Vertical extent and storey grid of a tier in world meters. */
export interface StoreyGrid {
	readonly bottomY: number;
	readonly topY: number;
	readonly datum: number;
	readonly floorHeight: number;
}

/** Lowest band that still receives a window, in meters. */
const MIN_GLAZED = 2;
/** Bands below this height join their neighbor, in meters. */
const MIN_BAND = 1e-3;
/** Most storeys of one tier. */
const MAX_STOREYS = 2_000;

/** Clamps `value` to `[min, max]`. */
export function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/**
 * Cuts a tier at `datum + k * floorHeight`. The bands cover its full height without gaps; partial
 * storeys at either end are too low for windows.
 *
 * @throws RangeError when the tier yields more than 2,000 bands, partial ones included, or `datum`
 * lies so far away that storey numbers lose integer precision.
 */
export function divideStoreys({ bottomY, topY, datum, floorHeight }: StoreyGrid): StoreyBand[] {
	const height = topY - bottomY;
	if (!(height / floorHeight <= MAX_STOREYS)) {
		throw new RangeError(`floorHeight must divide a tier into at most ${MAX_STOREYS} storeys`);
	}
	const first = Math.ceil((bottomY - datum) / floorHeight);
	if (!Number.isSafeInteger(first) || !Number.isSafeInteger(first + MAX_STOREYS)) {
		throw new RangeError('datum must lie within 2^53 storeys of the tier');
	}
	const levels = [0];
	for (let k = first; ; k++) {
		const y = datum + k * floorHeight - bottomY;
		if (y > height - MIN_BAND) break;
		if (y > MIN_BAND) levels.push(y);
	}
	// A datum between two storeys adds a partial band at each end.
	if (levels.length > MAX_STOREYS) {
		throw new RangeError(`floorHeight and datum must yield at most ${MAX_STOREYS} storeys`);
	}
	const last = Math.max(1, levels.length - 1);
	return levels.map((y0, index) => bandOf(index, y0, levels[index + 1] ?? height, index / last));
}

/**
 * Groups storeys into modules of at most `order`. Remainders spread evenly with the taller groups
 * at the bottom, for example five storeys of order three become `3 + 2`.
 */
export function groupStoreys(storeys: readonly StoreyBand[], order: number): StoreyGroup[] {
	const count = Math.ceil(storeys.length / Math.max(1, order));
	const small = Math.floor(storeys.length / count);
	const tall = storeys.length % count;
	return Array.from({ length: count }, (_, index) => {
		const start = index * small + Math.min(index, tall);
		const members = storeys.slice(start, start + small + (index < tall ? 1 : 0));
		const [first, last] = [members[0], members[members.length - 1]];
		const band = bandOf(index, first.y0, last.y1, index / Math.max(1, count - 1));
		return { ...band, storeys: members };
	});
}

/** Divides a wall into equal bays close to `target` meters; narrow drum facets share bays. */
export function divideBays({ width, edgeIndex, facets }: BayHost, target: number): BaySpan[] {
	const share = facetsPerBay(width, facets, target);
	if (share > 1) {
		const [index, facet] = [Math.floor(edgeIndex / share), edgeIndex % share];
		return [spanOf(`${index}`, index, -facet * width, share * width, facet === 0)];
	}
	const count = Math.max(1, Math.round(width / target));
	const first = facets > 1 ? edgeIndex * count : 0;
	const step = width / count;
	return Array.from({ length: count }, (_, i) =>
		spanOf(`${edgeIndex}/${i}`, first + i, i * step, step, true)
	);
}

/** Bay borders in meters without duplicates. */
export function bayBorders(bays: readonly BaySpan[]): number[] {
	return [...bays.map(({ x0 }) => x0), bays[bays.length - 1].x1];
}

/** Divisor of the facet count whose bay comes closest to `target`; a drum keeps three bays. */
function facetsPerBay(width: number, facets: number, target: number): number {
	let best = 1;
	for (let share = 2; share * 3 <= facets; share++) {
		const isCloser = Math.abs(share * width - target) < Math.abs(best * width - target);
		if (facets % share === 0 && isCloser) best = share;
	}
	return best;
}

function bandOf(index: number, y0: number, y1: number, t: number): StoreyBand {
	const height = y1 - y0;
	return { index, y0, y1, height, t, isGlazed: height >= MIN_GLAZED };
}

function spanOf(key: string, index: number, x0: number, width: number, isOwned: boolean): BaySpan {
	return { key, index, x0, x1: x0 + width, width, x: x0 + width / 2, isOwned };
}
