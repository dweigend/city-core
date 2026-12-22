/** Authored volumes and deterministic campus placements for the industrial grammar lab. */

import { type EdgeRole, type EnvelopePlacement, hashSeed, type Vec2, type VolumeInput } from '#lib';

/** Preview dimensions in meters. */
interface Dimensions {
	readonly width: number;
	readonly height: number;
	readonly depth: number;
}

/** One lab building, with a placement offset for centered primitives. */
interface BuildingVolume {
	readonly name: string;
	readonly volume: VolumeInput;
	readonly offsetX?: number;
}

const PARTY_WALLS: readonly EdgeRole[] = ['street', 'party', 'side', 'party'];
const BLOCK_COLUMNS = 5;
const BLOCK_ROWS = 5;
const LOT_COLUMNS = 8;
const LOT_ROWS = 5;
/** Quarter turns keep every prototype and its attached components within the lot clearance. */
const LOT_PITCH = 32;
const BLOCK_GAP = 18;

/** Four hall prototypes mix box, cylindrical, pentagonal and setback profiles. */
export const INDUSTRIAL_PROTOTYPES: readonly BuildingVolume[] = [
	{ name: 'hall', volume: { width: 18, depth: 14, height: 12 } },
	{ name: 'silo', volume: { shape: 'cylinder', radius: 7, height: 19, segments: 12 } },
	{ name: 'plant', volume: { shape: 'prism', sides: 5, radius: 9, height: 16 } },
	{ name: 'works', volume: stepped({ width: 19, depth: 16, height: 21 }) }
];

/** Builds the selected study; the district uses the centered prototypes separately. */
export function industrialVolumes(
	shape: string,
	dimensions: Dimensions
): readonly BuildingVolume[] {
	const { width, height, depth } = dimensions;
	const pyramid: VolumeInput = { shape: 'pyramid', width, height, depth };
	const sphere: VolumeInput = { shape: 'sphere', radius: height / 2, segments: 16, rings: 12 };
	switch (shape) {
		case 'trio':
			return [
				{ name: 'cube', volume: box(-20, dimensions) },
				{ name: 'pyramid', volume: pyramid },
				{ name: 'sphere', volume: sphere, offsetX: 20 }
			];
		case 'street-row':
			return Array.from({ length: 5 }, (_, i) => ({
				name: `lot-${i}`,
				volume: box((i - 2) * width, dimensions, PARTY_WALLS)
			}));
		case 'pyramid':
			return [{ name: shape, volume: pyramid }];
		case 'sphere':
			return [{ name: shape, volume: sphere }];
		case 'cylinder':
			return [{ name: shape, volume: { shape, radius: width / 2, height } }];
		case 'pentagon':
			return [{ name: shape, volume: { shape: 'prism', sides: 5, radius: width / 2, height } }];
		case 'stepped':
			return [{ name: shape, volume: stepped(dimensions) }];
		default:
			return [{ name: 'cube', volume: dimensions }];
	}
}

/** Places forty buildings in each of twenty-five blocks with wider aisles between blocks. */
export function industrialPlacements(): EnvelopePlacement[] {
	const columns = BLOCK_COLUMNS * LOT_COLUMNS;
	const rows = BLOCK_ROWS * LOT_ROWS;
	return Array.from({ length: columns * rows }, (_, i) => {
		const column = i % columns;
		const row = Math.floor(i / columns);
		const roll = hashSeed(7, 'industrial-lot', i);
		return {
			prototype: INDUSTRIAL_PROTOTYPES[roll % INDUSTRIAL_PROTOTYPES.length].name,
			position: [lotCenter(column, LOT_COLUMNS, columns), 0, lotCenter(row, LOT_ROWS, rows)],
			rotationY: (((roll >>> 2) % 4) * Math.PI) / 2,
			tone: (roll >>> 4) / 0x0fffffff
		};
	});
}

function lotCenter(index: number, lotsPerBlock: number, count: number): number {
	const blockOffset = Math.floor(index / lotsPerBlock) - (count / lotsPerBlock - 1) / 2;
	return (index - (count - 1) / 2) * LOT_PITCH + blockOffset * BLOCK_GAP;
}

function box(
	centerX: number,
	{ width, height, depth }: Dimensions,
	edgeRoles?: readonly EdgeRole[]
): VolumeInput {
	const left = centerX - width / 2;
	const right = centerX + width / 2;
	const front = depth / 2;
	return {
		ring: [
			[left, front],
			[right, front],
			[right, -front],
			[left, -front]
		],
		bottomY: 0,
		topY: height,
		edgeRoles
	};
}

/** Three inward setbacks preserve the L-wing's reflex corner at every level. */
function stepped({ width, depth, height }: Dimensions): VolumeInput {
	return {
		tiers: [0, 0.08, 0.16].map((inset, i) => {
			const left = (inset - 0.5) * width;
			const right = (0.5 - inset) * width;
			const front = (0.5 - inset) * depth;
			const back = (inset - 0.5) * depth;
			const elbowX = (0.1 - inset) * width;
			const elbowZ = -inset * depth;
			const ring: Vec2[] = [
				[left, front],
				[elbowX, front],
				[elbowX, elbowZ],
				[right, elbowZ],
				[right, back],
				[left, back]
			];
			return { ring, bottomY: (i * height) / 3, topY: ((i + 1) * height) / 3 };
		})
	};
}
