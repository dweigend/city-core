/** Plans all eco-hardware from the surfaces, the solved water and the planted layers. */

import type { FloraSurfaces } from '../../contracts/surfaces.ts';
import type { HydrologyPlan } from '../../hydrology/hydrology-types.ts';
import { facadeHardware } from './facade-hardware.ts';
import type { HardwarePlan } from './hardware-types.ts';
import { pergolas, plantingBed } from './roof-hardware.ts';
import { treeFurniture } from './tree-furniture.ts';

/** Layers that decide which hardware is needed. */
export interface HardwareNeeds {
	/** Shows facade, roof and street elements and the water system. */
	readonly isEquipped: boolean;
	readonly hasClimbers: boolean;
	readonly hasDecks: boolean;
	readonly hasTrees: boolean;
}

/** Plans beds and hardware. Beds stay without hardware because roof plants root in them. */
export function planHardware(
	surfaces: FloraSurfaces,
	hydrology: HydrologyPlan,
	{ isEquipped, hasClimbers, hasDecks, hasTrees }: HardwareNeeds,
	seed: number
): HardwarePlan {
	const beds = hasDecks ? surfaces.decks.map(plantingBed) : [];
	if (!isEquipped) return Object.freeze({ beds, items: [], cisterns: [], dripLines: [] });
	// Pits and benches belong to streets, not to trees on free ground.
	const furnished = hasTrees && surfaces.grounds.length === 0 ? surfaces.treeSlots : [];
	return Object.freeze({
		beds,
		items: [
			...surfaces.slots.flatMap((slots) => facadeHardware(slots, hydrology, hasClimbers, seed)),
			...pergolas(surfaces.decks, seed),
			...furnished.flatMap((slot) => treeFurniture(slot, seed))
		],
		cisterns: hydrology.cisterns,
		dripLines: surfaces.dripLines
	});
}
