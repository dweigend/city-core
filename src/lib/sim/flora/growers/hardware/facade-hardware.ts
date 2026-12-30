/** Places trellises, habitat panels, plant pockets and algae columns on free masonry strips. */

import { clamp } from 'three/src/math/MathUtils.js';
import { hashSeed } from '../../../seeded-random.ts';
import {
	type FacadeSlot,
	masonryToWorld,
	type SlotAllocation,
	surfaceToWorld
} from '../../contracts/surfaces.ts';
import type { HydrologyPlan } from '../../hydrology/hydrology-types.ts';
import type { HardwareItem, HardwareKind } from './hardware-types.ts';

type ItemSize = Pick<HardwareItem, 'width' | 'height' | 'depth'>;

const ALGAE: ItemSize = { width: 1.3, height: 2.9, depth: 0.42 };
/** Panels per building. */
const HABITATS = 2;
const POCKETS = 2;
/** Strips that compete for panels, best ones first. */
const PANEL_CANDIDATES = 14;

/** Places the hardware of one building. Trellises stand only where climbers grow. */
export function facadeHardware(
	slots: SlotAllocation,
	hydrology: HydrologyPlan,
	hasClimbers: boolean,
	seed: number
): HardwareItem[] {
	const place = (kind: HardwareKind, slot: FacadeSlot, size: ItemSize) =>
		itemOn(slot, kind, size, seed);
	const panels = panelSlots(slots, hydrology);
	return [
		...(slots.algae ? [place('algae', slots.algae, ALGAE)] : []),
		...(hasClimbers ? slots.trellises : []).map((slot) =>
			place('trellis', slot, trellisSize(slot))
		),
		...panels.slice(0, HABITATS).map((slot) => place('habitat', slot, panelSize(slot))),
		...panels
			.slice(HABITATS, HABITATS + POCKETS)
			.map((slot) => place('pockets', slot, panelSize(slot)))
	];
}

/** One strip next to the cistern comes first, then the dampest ones, where moss thrives. */
function panelSlots({ cistern, rest }: SlotAllocation, { surfaces }: HydrologyPlan): FacadeSlot[] {
	const moisture = ({ wall }: FacadeSlot) => surfaces.get(wall.key)?.meanMoisture ?? 0;
	const beside = rest.filter(({ wall }) => wall === cistern?.wall).slice(-1);
	const damp = rest
		.slice(0, PANEL_CANDIDATES)
		.filter((slot) => !beside.includes(slot))
		.sort((a, b) => moisture(b) - moisture(a));
	return [...beside, ...damp];
}

function itemOn(slot: FacadeSlot, kind: HardwareKind, size: ItemSize, seed: number): HardwareItem {
	const { wall } = slot;
	// Columns are wider than their strip and must not reach past the corner.
	const u = clamp(slot.u, size.width / 2, Math.max(size.width / 2, wall.width - size.width / 2));
	const key = `${wall.key}/${kind}/${u.toFixed(1)}`;
	const origin =
		kind === 'algae' ? surfaceToWorld(wall, u, 0, wall.footing) : masonryToWorld(wall, u, 0, 0);
	const frame = { origin, u: wall.u, w: wall.w };
	return { kind, key, ...frame, ...size, seed: hashSeed(seed, 'eco-hardware', key) };
}

function trellisSize({ width, wall }: FacadeSlot): ItemSize {
	return { width: clamp(width - 0.12, 0.62, 2.2), height: wall.height - 0.5, depth: 0.16 };
}

function panelSize({ width, wall }: FacadeSlot): ItemSize {
	return {
		width: clamp(width - 0.16, 0.5, 1.5),
		height: Math.min(2.6, wall.height - 0.9),
		depth: 0.1
	};
}
