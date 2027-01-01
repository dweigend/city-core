/** Derives plantable walls, hanging ledges and roof decks from one building. */

import type { Scope } from '../../envelope/envelope-scope.ts';
import type { FacadeProjection } from '../../grammars/index.ts';
import type { Vec3 } from '../../ports.ts';
import { ringContains } from '../contracts/ring-geometry.ts';
import type { DeckSurface, Ledge, Occluder, WallSurface } from '../contracts/surfaces.ts';
import { type PlacedScope, placeHeight, placeScope, stretchRects } from './building-pose.ts';
import { type FacadeReading, meshGrammarOf, type RoofCover, readFacade } from './facade-reading.ts';
import type { PlacedBuilding } from './placed-buildings.ts';
import { roofDeck } from './roof-decks.ts';

/** Surfaces of one building before water and hardware are planned. */
export interface BuildingSurfaces {
	readonly building: string;
	readonly walls: readonly WallSurface[];
	readonly ledges: readonly Ledge[];
	readonly decks: readonly DeckSurface[];
	readonly skippedPartyWalls: number;
}

/** Reach of facades that declare none: vines clear `wall`, strands clear `ledge`. */
const PLAIN_PROJECTION: FacadeProjection = { wall: 0.06, ledge: 0.18, footing: 0 };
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

/** Reads all surfaces in world meters. `occluders` holds the tiers of every building. */
export function buildingSurfaces(
	placed: PlacedBuilding,
	building: string,
	occluders: readonly Occluder[]
): BuildingSurfaces {
	const reading = readFacade(placed);
	const projection = projectionOf(placed);
	const baseY = placeHeight(placed, placed.envelope.volume.bottomY);
	const scopes = placed.envelope.roots.map((root) => placeScope(placed, root));
	const faces = scopes.filter(({ root }) => !root.context.isTierTop);
	const open = faces.filter(({ root }) => root.context.edgeRole !== 'party');
	return {
		building,
		walls: open
			.filter(({ root }) => isPlantable(root))
			.map((face) => ({
				...wallOf(face, building, projection.wall, reading),
				// Steps or a bank only stand in front of ground walls.
				footing: face.root.origin[1] - baseY < 0.5 ? projection.footing : 0
			})),
		ledges: open
			.filter(({ root }) => isLedge(root, baseY, occluders))
			.map(({ root }) => ledgeOf(root, building, projection.ledge)),
		decks: scopes
			.filter(({ root }) => root.context.isTierTop)
			.flatMap((face) => roofDeck(face.root, building, coverOf(face, reading), occluders)),
		skippedPartyWalls: faces.length - open.length
	};
}

/** Scaled houses project farther. A joined foot carries no steps. */
function projectionOf({ envelope, params, scale }: PlacedBuilding): FacadeProjection {
	const { wall, ledge, footing } =
		meshGrammarOf(envelope)?.projection?.(params) ?? PLAIN_PROJECTION;
	const factor = Math.max(scale[0], scale[2]);
	const reach = envelope.baseRole === 'joint' ? 0 : footing;
	return { wall: wall * factor, ledge: ledge * factor, footing: reach * factor };
}

function coverOf({ root, stretch }: PlacedScope, { roofs }: FacadeReading): RoofCover | undefined {
	const cover = roofs.get(root.context.wallKey);
	return cover && { ...cover, rects: stretchRects(cover.rects, stretch) };
}

function wallOf(
	{ root, stretch }: PlacedScope,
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
		openings: stretchRects(openings.get(wallKey) ?? [], stretch),
		guides: [],
		reliefOffset,
		jointPitch: JOINT_PITCH
	};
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
