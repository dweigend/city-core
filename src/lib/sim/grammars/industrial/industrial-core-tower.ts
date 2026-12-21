/** Bakes a concrete service core with formwork joints, framed slit windows and a metal coping. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMembers } from './industrial-members.ts';
import { UP } from './industrial-sections.ts';
import type { StairSite } from './industrial-stair-tower.ts';

/** Solid share of the reserved half extents. */
const BODY_SHARE = 0.9;
const COPING = 0.2;
const COPING_LIP = 0.07;
/** Half height and depth of a V-joint between two pours, and its gap to a slit frame. */
const JOINT = 0.05;
const JOINT_GAP = 0.12;
/** Slit width and height, its frame around it and the relief of glass and frame. */
const SLIT = [0.26, 1.5] as const;
const SLIT_FRAME = 0.07;
const SLIT_RELIEF = [0.05, 0.03] as const;

type CoreSite = Pick<StairSite, 'center' | 'wall' | 'half' | 'depth' | 'top'>;

/** Emits the core. Pour joints frame every window row; joints and frames appear at LOD 0 only. */
export function emitCoreTower(
	members: IndustrialMembers,
	site: CoreSite,
	storeys: readonly number[]
): void {
	const { center, wall, top } = site;
	const [half, depth] = [site.half * BODY_SHARE, site.depth * BODY_SHARE];
	const ring = (y: number, inset = 0) => {
		const at = (across: number, out: number): Vector3 =>
			center
				.clone()
				.addScaledVector(wall.tangent, across * (half - inset))
				.addScaledVector(wall.outward, out * (depth - inset))
				.setY(y);
		return [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
	};
	if (members.lod === 2) {
		members.sweep([ring(center.y), ring(top)], 'trim');
		return;
	}
	const windows = storeys.slice(1).flatMap((ceiling, i) => {
		const tall = ceiling - storeys[i] > SLIT[1] + 4 * JOINT_GAP;
		return tall && ceiling <= top ? [(storeys[i] + ceiling) / 2] : [];
	});
	const reach = SLIT[1] / 2 + SLIT_FRAME + JOINT_GAP;
	const joints = members.lod === 0 ? windows.flatMap((y) => [y - reach, y + reach]) : [];
	const rings = joints.flatMap((y) => [ring(y - JOINT), ring(y, JOINT), ring(y + JOINT)]);
	members.sweep([ring(center.y), ...rings, ring(top - COPING)], 'trim');
	members.sweep([ring(top - COPING, -COPING_LIP), ring(top, -COPING_LIP)], 'metal');
	for (const middle of windows) emitSlits(members, { ...site, half, depth }, middle);
}

/** One slit on each free face, centered on the storey. */
function emitSlits(members: IndustrialMembers, site: CoreSite, middle: number): void {
	const { center, wall, half, depth } = site;
	const { tangent, outward } = wall;
	const faces = [
		{ normal: outward, side: tangent, reach: depth },
		{ normal: tangent, side: outward, reach: half },
		{ normal: tangent.clone().negate(), side: outward, reach: half }
	];
	for (const { normal, side, reach } of faces) {
		const axis = center.clone().addScaledVector(normal, reach).setY(middle);
		const panel = ([width, height]: readonly [number, number], relief: number) =>
			members.box(
				axis.clone().addScaledVector(UP, -height / 2),
				axis.clone().addScaledVector(UP, height / 2),
				side,
				[width, 2 * relief],
				relief === SLIT_RELIEF[0] ? 'infill' : 'metal',
				'slab'
			);
		panel(SLIT, SLIT_RELIEF[0]);
		if (members.lod !== 0) continue;
		panel([SLIT[0] + 2 * SLIT_FRAME, SLIT[1] + 2 * SLIT_FRAME], SLIT_RELIEF[1]);
	}
}
