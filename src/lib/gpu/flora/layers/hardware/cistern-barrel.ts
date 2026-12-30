/** Ribbed rainwater barrel: x along the wall, y up, z off the wall, origin below its axis (A9). */

import { BoxGeometry, type BufferGeometry, TorusGeometry } from 'three/webgpu';
import type { CisternState } from '../../../../sim/flora/hydrology/hydrology-types.ts';
import type { Vec2 } from '../../../../sim/ports.ts';
import { GAUGE_ANGLE, PLINTH_HEIGHT, type SightGauge, sightGauge } from './cistern-site.ts';
import { ecoPaints } from './eco-paints.ts';
import { ecoBar, ecoBox, ecoLathe, ecoPart } from './eco-parts.ts';

const { barrel, barrelLid, coping, gaugeGlass, pipeCopper, plinth, zinc } = ecoPaints;
const COPING_HEIGHT = 0.07;
const LID_HEIGHT = 0.16;
const RIB_DEPTH = 0.022;
const PROFILE_ROWS = 44;
const AROUND = 32;

/** Plinth, barrel, lid, overflow, tap and gauge fittings. */
export function cisternBarrel(cistern: CisternState): BufferGeometry[] {
	const { radius, height } = cistern;
	const side = radius * 2.25;
	const block = PLINTH_HEIGHT - COPING_HEIGHT;
	const lid: readonly Vec2[] = [
		[radius * 1.05, height - 0.05],
		[radius * 1.05, height + 0.015],
		[radius * 0.98, height + 0.04],
		[radius * 0.24, height + LID_HEIGHT],
		[0, height + LID_HEIGHT]
	];
	const collar = new TorusGeometry(radius + 0.012, 0.03, 8, AROUND).rotateX(Math.PI / 2);
	return [
		ecoBox([side, block, side], [0, block / 2, 0], plinth),
		ecoBox([side * 1.08, COPING_HEIGHT, side * 1.08], [0, block + COPING_HEIGHT / 2, 0], coping),
		ecoLathe(barrelProfile(cistern), [0, 0, 0], barrel, AROUND),
		ecoLathe(lid, [0, 0, 0], barrelLid, AROUND),
		ecoPart(collar.translate(0, height - 0.17, 0), zinc),
		...overflowSpout(cistern),
		...tap(radius),
		...gaugeFittings(sightGauge(cistern))
	];
}

/** Two groups of three round ribs. */
function barrelProfile({ radius, height }: CisternState): Vec2[] {
	const top = height - 0.05;
	const profile = Array.from({ length: PROFILE_ROWS + 1 }, (_, i): Vec2 => {
		const share = i / PROFILE_ROWS;
		const isRibbed = (share > 0.2 && share < 0.38) || (share > 0.64 && share < 0.82);
		const wave = isRibbed ? Math.abs(Math.sin(((share - 0.2) / 0.06) * Math.PI)) : 0;
		return [radius + RIB_DEPTH * wave, PLINTH_HEIGHT + (top - PLINTH_HEIGHT) * share];
	});
	return [[radius * 0.9, PLINTH_HEIGHT], ...profile];
}

function overflowSpout({ radius, height }: CisternState): BufferGeometry[] {
	const x = -radius - 0.13;
	return [
		ecoBar([-radius * 0.9, height - 0.17, 0], [x, height - 0.19, 0], 0.04, zinc, 10),
		ecoBar([x, height - 0.19, 0], [x, height - 0.42, 0], 0.04, zinc, 10)
	];
}

function tap(radius: number): BufferGeometry[] {
	const y = PLINTH_HEIGHT + 0.16;
	const z = radius + 0.13;
	return [
		ecoBar([0, y, radius - 0.03], [0, y, z], 0.028, pipeCopper, 10),
		ecoBar([0, y, z], [0, y - 0.1, z], 0.022, pipeCopper, 10),
		ecoBox([0.12, 0.022, 0.022], [0, y + 0.05, radius + 0.08], pipeCopper)
	];
}

/** Pale backing behind the water column, held by two copper caps. */
function gaugeFittings({ x, z, bottom, length }: SightGauge): BufferGeometry[] {
	const backing = new BoxGeometry(0.085, length, 0.02).translate(0, 0, -0.035);
	const placed = backing.rotateY(GAUGE_ANGLE).translate(x, bottom + length / 2, z);
	const caps = [bottom - 0.03, bottom + length + 0.03].flatMap((y) => [
		ecoBar([x, y - 0.035, z], [x, y + 0.035, z], 0.048, pipeCopper, 10),
		ecoBar([x * 0.88, y, z * 0.88], [x, y, z], 0.026, pipeCopper, 10)
	]);
	return [ecoPart(placed, gaugeGlass), ...caps];
}
