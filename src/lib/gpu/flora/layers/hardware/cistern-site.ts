/** Stand of each cistern in front of its wall and the water level in its sight gauge (A9). */

import { Matrix4, Vector3 } from 'three/webgpu';
import type { FacadeSlot } from '../../../../sim/flora/contracts/surfaces.ts';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import type { CisternState } from '../../../../sim/flora/hydrology/hydrology-types.ts';

/** Height of the plinth below the barrel in meters. */
export const PLINTH_HEIGHT = 0.3;
/** Angle of the gauge from the outward axis in radians. */
export const GAUGE_ANGLE = 0.62;

const UP = new Vector3(0, 1, 0);

/** One cistern with the masonry strip that is reserved for it. */
export interface CisternSite {
	readonly cistern: CisternState;
	readonly slot: FacadeSlot;
	/** From the frame of the barrel (x along the wall, y up, z off the wall) to the world. */
	readonly frame: Matrix4;
}

/** Upright glass tube on the front of a barrel, in the frame of the barrel in meters. */
export interface SightGauge {
	readonly x: number;
	readonly z: number;
	readonly bottom: number;
	readonly length: number;
}

/** All cisterns of the planned hardware. */
export function cisternSites({ surfaces, hardware }: FloraPlan): CisternSite[] {
	const slots = new Map(surfaces.slots.map(({ building, cistern }) => [building, cistern]));
	return hardware.cisterns.flatMap((cistern) => {
		const slot = slots.get(cistern.building);
		if (!slot) return [];
		const outward = new Vector3(...slot.wall.w);
		const frame = new Matrix4().makeBasis(UP.clone().cross(outward), UP, outward);
		return [{ cistern, slot, frame: frame.setPosition(...cistern.position) }];
	});
}

/** Gauge of a barrel. Its water column is `length * fill` tall. */
export function sightGauge({ radius, height }: CisternState): SightGauge {
	const reach = radius + 0.075;
	const body = height - PLINTH_HEIGHT;
	return {
		x: Math.sin(GAUGE_ANGLE) * reach,
		z: Math.cos(GAUGE_ANGLE) * reach,
		bottom: PLINTH_HEIGHT + body * 0.14,
		length: body * 0.7
	};
}

/** Foot of the water column in world meters and its height. */
export function gaugeColumn({ cistern, frame }: CisternSite): number[] {
	const { x, z, bottom, length } = sightGauge(cistern);
	return [...new Vector3(x, bottom, z).applyMatrix4(frame), length * cistern.fill];
}
