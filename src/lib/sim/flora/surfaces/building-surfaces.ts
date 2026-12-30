/** Derives plantable walls, hanging ledges and roof decks from one Envelope. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { Scope } from '../../envelope/envelope-scope.ts';
import { podiumReach } from '../../grammars/eco/core/eco-base.ts';
import { grammars } from '../../grammars/index.ts';
import type { Vec3 } from '../../ports.ts';
import { ringContains } from '../contracts/ring-geometry.ts';
import type { DeckSurface, Ledge, Occluder, WallSurface } from '../contracts/surfaces.ts';
import { type FacadeReading, readFacade } from './facade-reading.ts';
import { roofDeck } from './roof-decks.ts';

/** Surfaces of one building before water and hardware are planned. */
export interface BuildingSurfaces {
	readonly building: string;
	readonly walls: readonly WallSurface[];
	readonly ledges: readonly Ledge[];
	readonly decks: readonly DeckSurface[];
	readonly skippedPartyWalls: number;
}

/** Projection of facade relief in meters: vines clear `wall`, strands clear `ledge`. */
const RELIEF: Readonly<Record<string, { readonly wall: number; readonly ledge: number }>> = {
	eco: { wall: 0.12, ledge: 0.55 },
	historic: { wall: 0.1, ledge: 0.24 }
};
const PLAIN_RELIEF = { wall: 0.06, ledge: 0.18 } as const;
/** Mortar joints in meters along and up the wall. */
const JOINT_PITCH: readonly [number, number] = Object.freeze([1.35, 0.65] as const);
/** Largest vertical part of a wall normal; steeper faces are roofs. */
const MAX_SLOPE = 0.25;
/** Largest difference in meters between the lower and upper edge of a plantable face. */
const MAX_TAPER = 0.5;
const MIN_WALL = { width: 1.2, height: 1.8 } as const;
const MIN_LEDGE = { height: 3, span: 1.8 } as const;
/** Drop of a ledge below the wall top in meters. */
const LEDGE_DROP = 0.08;

/** Reads all surfaces of an Envelope. `occluders` holds the tiers of every building. */
export function buildingSurfaces(
	envelope: Envelope,
	building: string,
	occluders: readonly Occluder[]
): BuildingSurfaces {
	const reading = readFacade(envelope);
	const relief = RELIEF[envelope.facade ?? ''] ?? PLAIN_RELIEF;
	const faces = envelope.roots.filter(({ context }) => !context.isTierTop);
	const open = faces.filter(({ context }) => context.edgeRole !== 'party');
	return {
		building,
		walls: open.filter(isPlantable).map((root) => ({
			...wallOf(root, building, relief.wall, reading),
			footing: footingOf(envelope, root)
		})),
		ledges: open
			.filter((root) => isLedge(root, envelope.volume.bottomY, occluders))
			.map((root) => ledgeOf(root, building, relief.ledge)),
		decks: envelope.roots
			.filter(({ context }) => context.isTierTop)
			.flatMap((root) =>
				roofDeck(root, building, reading.roofs.get(root.context.wallKey), occluders)
			),
		skippedPartyWalls: faces.length - open.length
	};
}

function wallOf(
	root: Scope,
	building: string,
	reliefOffset: number,
	{ openings }: FacadeReading
): Omit<WallSurface, 'footing'> {
	const { wallKey } = root.context;
	const { u, v, w } = root;
	return {
		key: `${building}/${wallKey}`,
		building,
		origin: offset(root.origin, w, reliefOffset),
		...{ u, v, w },
		width: root.size[0],
		height: root.size[1],
		openings: openings.get(wallKey) ?? [],
		guides: [],
		reliefOffset,
		jointPitch: JOINT_PITCH
	};
}

/** Only Eco buildings put steps or a bank in front of their ground walls. */
function footingOf({ facade, params, volume }: Envelope, root: Scope): number {
	const isGround = root.origin[1] - volume.bottomY < 0.5;
	return facade === 'eco' && isGround ? podiumReach(grammars.eco.extract(params)) : 0;
}

function ledgeOf(root: Scope, building: string, overhang: number): Ledge {
	const { u, v, w } = root;
	const [span, height] = root.size;
	const lip = offset(root.origin, v, height - LEDGE_DROP);
	return {
		key: `${building}/${root.context.wallKey}/ledge`,
		building,
		origin: offset(lip, w, overhang),
		...{ u, w, span, overhang },
		dropClearance: Math.max(1.8, height - 0.35)
	};
}

function isPlantable(root: Scope): boolean {
	const { width, height } = MIN_WALL;
	return isUpright(root) && root.size[0] >= width && root.size[1] >= height;
}

/** Only an open parapet carries strands; a wall below a flush upper tier does not. */
function isLedge(root: Scope, baseY: number, occluders: readonly Occluder[]): boolean {
	if (!isUpright(root) || root.size[0] < MIN_LEDGE.span) return false;
	if (root.y1 - baseY < MIN_LEDGE.height) return false;
	const middle = offset(offset(root.origin, root.u, root.size[0] / 2), root.w, -0.35);
	const y = root.y1 + 0.5;
	return !occluders.some(
		({ ring, bottomY, topY }) =>
			y >= bottomY && y <= topY && ringContains(ring, middle[0], middle[2])
	);
}

function isUpright({ w, size, topOffset, topSpan, profile }: Scope): boolean {
	const taper = Math.max(Math.abs(topOffset), Math.abs(topOffset + topSpan - size[0]));
	return Math.abs(w[1]) <= MAX_SLOPE && taper <= MAX_TAPER && profile.length <= 2;
}

function offset(point: Vec3, axis: Vec3, distance: number): Vec3 {
	return [
		point[0] + axis[0] * distance,
		point[1] + axis[1] * distance,
		point[2] + axis[2] * distance
	];
}
