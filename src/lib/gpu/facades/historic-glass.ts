/** Opaque historic glazing: a dim room behind each pane, drawn curtains and a Fresnel sky sheen. */

import * as tsl from 'three/tsl';
import { rgb, signedHash } from './historic-masonry.ts';

const { float, floor, mix, positionWorld, smoothstep, vec3 } = tsl;

/** Room cell in meters (along the wall, story height): one interior tone per cell. */
const ROOM = { width: 2.6, height: 3.4 };
/** Share of rooms with a warm lamp inside. */
const LIT_SHARE = 0.16;

/**
 * Opaque panes never reveal hollow back faces. A per-room tone and lamp, darker depth when
 * seen face-on, curtain folds and a sky reflection at grazing angles fake the interior.
 *
 * @returns Albedo, emission, roughness and metalness of every `MaterialRole.glass` fragment.
 */
export function glazing() {
	const along = tsl.uv().x;
	const cell = floor(vec3(along.div(ROOM.width), positionWorld.y.div(ROOM.height), 0));
	const house = floor(positionWorld.x.mul(0.05)).add(floor(positionWorld.z.mul(0.05)).mul(31));
	const room = signedHash(cell.x.mul(7.31).add(cell.y.mul(53.7)).add(house.mul(0.917)));
	const lit = smoothstep(1 - LIT_SHARE, 1 - LIT_SHARE * 0.7, room);
	const facing = tsl.normalView.dot(tsl.positionViewDirection).abs();
	const fresnel = facing.oneMinus().pow(3);
	const depth = mix(1, 0.55, facing);
	const folds = tsl.sin(along.mul(48)).mul(0.25).add(0.75);
	const drape = smoothstep(0.45, 0.8, signedHash(cell.x.mul(3.7).add(cell.y.mul(11.3)).add(5)));
	const interior = mix(rgb(0x1d1a17), rgb(0x463627), room.mul(0.6)).mul(depth);
	const sky = mix(rgb(0x0e1218), rgb(0x9fb6cc), fresnel.mul(0.7).add(0.16)).mul(0.5);
	return {
		color: mix(interior, rgb(0x7a634c), drape.mul(folds).mul(0.6)),
		emission: sky.add(rgb(0xffb46b).mul(lit.mul(0.22))),
		roughness: float(0.06),
		metalness: mix(0.1, 0.6, fresnel)
	};
}
