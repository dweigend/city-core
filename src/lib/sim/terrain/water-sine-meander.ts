/**
 * Integrates a sine-generated river with optional Kinoshita third harmonics.
 *
 * @source https://pubs.usgs.gov/pp/0422h/report.pdf#page=10 (equation 10)
 * @paper Langbein and Leopold (1966), River Meanders — Theory of Minimum Variance
 */

interface Harmonics {
	/** Cosine and sine weights relative to the fundamental heading amplitude. */
	readonly skewCos: number;
	readonly skewSin: number;
}

export interface ChannelSection {
	/** Signed cross-stream displacement in meters. */
	readonly offset: number;
	/** Unit tangent projected onto the downstream axis for width correction. */
	readonly forward: number;
	/** Heading derivative with respect to arc length, in inverse meters. */
	readonly kappaGuide: number;
}

interface Meander {
	/** Projected length of one full cycle in meters. */
	readonly period: number;
	/** Lower bound for tangent projection, used to bound the moving corridor. */
	readonly minForward: number;
	/** Inverts a signed downstream station in meters. */
	readonly sample: (downstream: number) => ChannelSection;
}

/** One period of midpoint chords. Angular limits in radians preserve monotone projection. */
const bend = {
	chords: 512, // gives sub-meter chords for the terrain wavelengths
	midpoint: 0.5,
	turn: 2 * Math.PI,
	harmonic: 3, // odd multiples close the lateral displacement over a full turn
	headingLimit: Math.PI / 2,
	straightRatio: 1,
	tolerance: 1e-10, // absolute error in dimensionless arc length ratio
	iterationLimit: 53 // binary64 significand bits
} as const;

const straight = { offset: 0, forward: 1, kappaGuide: 0 } as const;

/** Calibrates one guide from arc length in meters, length ratio in [1, 1.32] and phase in radians. */
export function sineMeander(
	arcLength: number,
	ratio: number,
	phase: number,
	shape: Harmonics
): Meander {
	if (ratio === bend.straightRatio)
		return { period: arcLength, minForward: 1, sample: () => straight };
	const { chords, midpoint, turn, harmonic } = bend;
	const theta = (index: number) => (turn * index) / chords + phase;
	const weights = Float64Array.from({ length: chords }, (_, i) =>
		heading(theta(i + midpoint), shape)
	);
	const bound = 1 + Math.abs(shape.skewCos) + Math.abs(shape.skewSin);
	const amplitude = solveHeading(ratio, weights, bend.headingLimit / bound);
	const { stations, offsets, center } = integrate(arcLength / chords, weights, amplitude);
	const period = stations[chords];
	const { skewCos, skewSin } = shape;
	function sample(downstream: number): ChannelSection {
		const distance = downstream - period * Math.floor(downstream / period);
		const start = locateChord(stations, distance);
		const fraction = (distance - stations[start]) / (stations[start + 1] - stations[start]);
		const offset = offsets[start] + fraction * (offsets[start + 1] - offsets[start]) - center;
		const angle = theta(start + fraction);
		const forward = Math.cos(amplitude * heading(angle, shape));
		const derivative =
			-Math.sin(angle) -
			harmonic * skewCos * Math.sin(harmonic * angle) +
			harmonic * skewSin * Math.cos(harmonic * angle);
		return { offset, forward, kappaGuide: (turn * amplitude * derivative) / arcLength };
	}
	return { period, minForward: Math.cos(amplitude * bound), sample };
}

/** Evaluates the dimensionless heading at a phase in radians. */
function heading(angle: number, { skewCos, skewSin }: Harmonics): number {
	const third = bend.harmonic * angle;
	return Math.cos(angle) + skewCos * Math.cos(third) + skewSin * Math.sin(third);
}

/** Closes the periodic seam exactly before centering between the extreme bends. */
function integrate(length: number, weights: Float64Array, amplitude: number) {
	const stations = new Float64Array(bend.chords + 1);
	const offsets = new Float64Array(bend.chords + 1);
	let minimum = 0;
	let maximum = 0;
	for (let end = 1; end <= bend.chords; end++) {
		const angle = amplitude * weights[end - 1];
		stations[end] = stations[end - 1] + length * Math.cos(angle);
		if (end === bend.chords) break;
		offsets[end] = offsets[end - 1] + length * Math.sin(angle);
		minimum = Math.min(minimum, offsets[end]);
		maximum = Math.max(maximum, offsets[end]);
	}
	return { stations, offsets, center: (minimum + maximum) / 2 };
}

/** Brackets the target strictly below a right angle, even if all harmonics reinforce. */
function solveHeading(target: number, weights: Float64Array, limit: number): number {
	let lower = 0;
	let upper = limit;
	if (projectedRatio(upper, weights) <= target) throw new RangeError('Unreachable guide ratio');
	for (let pass = 0; pass < bend.iterationLimit; pass++) {
		const candidate = (lower + upper) / 2;
		const error = projectedRatio(candidate, weights) - target;
		if (Math.abs(error) <= bend.tolerance) return candidate;
		if (error > 0) upper = candidate;
		else lower = candidate;
	}
	throw new Error('Meander heading failed to converge');
}

/** Integrates unit chord projections over one full turn pair. */
function projectedRatio(amplitude: number, weights: Float64Array): number {
	let projection = 0;
	for (const weight of weights) projection += Math.cos(amplitude * weight);
	return bend.chords / projection;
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
