/** Names the buildings around a Flora node and reads the prisms that shade its plants. */

import type { Occluder } from '../contracts/surfaces.ts';
import { placeHeight, placeRing } from './building-pose.ts';
import type { PlacedBuilding } from './placed-buildings.ts';

/** One world prism per tier. `names` holds the key of each building. */
export function buildingOccluders(
	buildings: readonly PlacedBuilding[],
	names: readonly string[]
): Occluder[] {
	return buildings.flatMap((item, i) =>
		item.envelope.volume.tiers.map(({ ring, bottomY, topY }) => ({
			building: names[i],
			ring: placeRing(item, ring),
			bottomY: placeHeight(item, bottomY),
			topY: placeHeight(item, topY)
		}))
	);
}

/** Assigns collision-free building keys while preserving unique authored names (A6). */
export function buildingNames(buildings: readonly PlacedBuilding[]): string[] {
	const authored = new Set(buildings.map(({ name }) => name).filter(Boolean));
	const used = new Set<string>();
	let fallback = 0;
	return buildings.map(({ name }) => {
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
