/** Sequences of well depths that scatter sound evenly, fitted to the span of a bay. */

/** Primes of the sequence, from the finest period down. */
const PRIMES = [11, 7, 5] as const;
/** Narrowest well in meters that a bay casts. */
const MIN_WELL = 0.45;

/** Largest prime whose `prime - 1` wells fit `span` meters, or the smallest prime on a tight span. */
export function fitPrime(span: number): number {
	return PRIMES.find((prime) => span / (prime - 1) >= MIN_WELL) ?? PRIMES[PRIMES.length - 1];
}

/**
 * Depth shares in [0, 1] of one period with `prime` slots; slot 0 is the pier on the wall plane.
 *
 * Adapted from `city-reference/surface-residue-diffuser.ts` after Schroeder 1979, JASA 65(4), 958–963
 * (https://doi.org/10.1121/1.382601), and Schroeder 1980, Physics Today 33(10), 24–30
 * (https://doi.org/10.1063/1.2913787). The port divides by the prime; a facade divides by the largest
 * residue instead, so that the deepest well reaches the authored depth.
 *
 * @param primitive - `true` follows the powers of the smallest primitive root, otherwise the squares.
 * @param turn - Seeded share in [0, 1) that picks a factor; a multiplied sequence diffuses as well.
 */
export function residueWells(prime: number, primitive: boolean, turn: number): readonly number[] {
	const factor = 1 + Math.floor(turn * (prime - 1));
	const sequence = primitive ? rootPowers(prime) : quadraticResidues(prime);
	const residues = sequence.map((residue) => (residue * factor) % prime);
	const largest = Math.max(...residues);
	return residues.map((residue) => residue / largest);
}

function quadraticResidues(prime: number): number[] {
	return Array.from({ length: prime }, (_, n) => (n * n) % prime);
}

/** Powers of the smallest generator, which visit every residue once; other candidates repeat early. */
function rootPowers(prime: number): number[] {
	for (let root = 2; root < prime; root++) {
		const powers = [0, root];
		while (powers[powers.length - 1] !== 1) powers.push((powers[powers.length - 1] * root) % prime);
		if (powers.length === prime) return powers;
	}
	throw new RangeError('Residue wells require an odd prime');
}
