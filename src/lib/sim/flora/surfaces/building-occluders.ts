/** Names the Envelopes next to a Flora node and reads the prisms that shade its plants. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { Occluder } from '../contracts/surfaces.ts';

/** One prism per tier. `names` holds the building key of each Envelope. */
export function buildingOccluders(
	envelopes: readonly Envelope[],
	names: readonly string[]
): Occluder[] {
	return envelopes.flatMap(({ volume }, i) =>
		volume.tiers.map(({ ring, bottomY, topY }) => ({ building: names[i], ring, bottomY, topY }))
	);
}

/** Assigns collision-free building keys while preserving unique authored Envelope names (A6). */
export function buildingNames(envelopes: readonly Envelope[]): string[] {
	const authored = new Set(envelopes.map(({ name }) => name).filter(Boolean));
	const used = new Set<string>();
	let fallback = 0;
	return envelopes.map(({ name }) => {
		if (name && !used.has(name)) {
			used.add(name);
			return name;
		}
		const prefix = name ? `${name}#` : 'env-';
		while (authored.has(`${prefix}${fallback}`) || used.has(`${prefix}${fallback}`)) fallback++;
		const key = `${prefix}${fallback++}`;
		used.add(key);
		return key;
	});
}
