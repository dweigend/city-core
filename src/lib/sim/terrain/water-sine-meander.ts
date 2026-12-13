/**
 * Integrates one period of a sine-generated river and samples its repeated centerline.
 *
 * @source   https://pubs.usgs.gov/pp/0422h/report.pdf#page=10 (equation 10)
 * @paper Langbein and Leopold (1966), River Meanders — Theory of Minimum Variance
 */

interface ChannelSection {
	/** Signed cross-stream displacement in meters. */
	readonly offset: number;
	/** Unit tangent projected onto the downstream axis for width correction. */
	readonly forward: number;
}

/** One period of midpoint chords. Angular limits in radians preserve monotone projection. */
const bend = {
	chords: 512, // gives sub-meter chords for the terrain wavelengths
	midpoint: 0.5,
	turn: 2 * Math.PI,
	headingLimit: Math.PI / 2,
	straightRatio: 1,
	tolerance: 1e-10, // absolute error in dimensionless arc length ratio
	iterationLimit: 53 // binary64 significand bits
} as const;

/** Samples a periodic guide from arc length in meters, length ratio in [1, 2] and phase in radians. */
export function sineMeander(
	arcLength: number,
	ratio: number,
	phase: number
): (downstream: number) => ChannelSection {
	if (ratio === bend.straightRatio) return () => ({ offset: 0, forward: 1 });
	const amplitude = solveHeading(ratio);
	const { chords, midpoint } = bend;
	const chordLength = arcLength / chords;
	const stations = new Float64Array(chords + 1);
	const offsets = new Float64Array(chords + 1);
	for (let end = 1; end <= chords; end++) {
		const angle = heading(amplitude, end - midpoint, phase);
		stations[end] = stations[end - 1] + chordLength * Math.cos(angle);
		offsets[end] = offsets[end - 1] + chordLength * Math.sin(angle);
	}
	// Close the periodic seam exactly and center the reach around its two extreme bends.
	offsets[chords] = 0;
	const center = (Math.max(...offsets) + Math.min(...offsets)) / 2;
	const period = stations[chords];
	return (downstream) => {
		const distance = downstream - period * Math.floor(downstream / period);
		const start = locateChord(stations, distance);
		const fraction = (distance - stations[start]) / (stations[start + 1] - stations[start]);
		const offset = offsets[start] + fraction * (offsets[start + 1] - offsets[start]) - center;
		const forward = Math.cos(heading(amplitude, start + fraction, phase));
		return { offset, forward };
	};
}

/** Solves the integrated ratio directly in place of the paper's approximate angle fit. */
function solveHeading(target: number): number {
	let lower = 0;
	let upper: number = bend.headingLimit;
	for (let pass = 0; pass < bend.iterationLimit; pass++) {
		const candidate = (lower + upper) / 2;
		const error = projectedRatio(candidate) - target;
		if (Math.abs(error) <= bend.tolerance) return candidate;
		if (error > 0) upper = candidate;
		else lower = candidate;
	}
	throw new Error('Meander heading failed to converge');
}

/** Integrates unit chord projections over one full turn pair. */
function projectedRatio(amplitude: number): number {
	let projection = 0;
	for (let chord = 0; chord < bend.chords; chord++) {
		projection += Math.cos(heading(amplitude, chord + bend.midpoint, 0));
	}
	return bend.chords / projection;
}

/** Tangent angle in radians at a fractional chord index. */
function heading(amplitude: number, index: number, phase: number): number {
	return amplitude * Math.cos((bend.turn * index) / bend.chords + phase);
}

/** Finds the bracketing stations with a fixed, extent-independent search bound. */
function locateChord(stations: Float64Array, distance: number): number {
	let start = 0;
	let end: number = bend.chords;
	while (end - start > 1) {
		const split = Math.floor((start + end) / 2);
		if (stations[split] > distance) end = split;
		else start = split;
	}
	return start;
}
