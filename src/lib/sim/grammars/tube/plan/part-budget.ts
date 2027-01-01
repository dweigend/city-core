/** Triangle governor: measures every part and sheds detail by silhouette priority to fit a budget. */

import type { FacadeLod } from '../../facade/facade-types.ts';
import type { Corner, DrawContext, PartDetail, TubeSink, TubeWall } from '../core/tube-types.ts';
import type { TubePaint } from '../tube-paints.ts';

/** Role of a part in the silhouette. */
export type PartKind =
	| 'shell'
	| 'skin'
	| 'parapet'
	| 'column'
	| 'beam'
	| 'minorBeam'
	| 'brace'
	| 'minorBrace'
	| 'crown'
	| 'stay'
	| 'deck'
	| 'truss'
	| 'pod'
	| 'transit'
	| 'trunk'
	| 'branch'
	| 'room'
	| 'cowl'
	| 'intake'
	| 'rigging';

/** Independently drawn part of a building. */
export interface TubePart {
	readonly kind: PartKind;
	/** Stable rank in `[0, 1)`; higher ranks lose detail first. */
	readonly rank: number;
	/** Shows collars, hubs and rings at the finest level. */
	readonly hasJoints: boolean;
	/** Draws the part at the fineness of the context. */
	readonly draw: (context: DrawContext) => void;
}

/** Part with its final fineness. */
export interface GovernedPart {
	readonly part: TubePart;
	readonly detail: PartDetail;
}

/** Largest triangle count of one building per LOD. */
const BUDGETS: Readonly<Record<FacadeLod, number>> = { 0: 48_000, 1: 14_000, 2: 2_000 };

/** Fineness levels from full detail to the coarsest one; `GONE` follows. */
const LEVELS: readonly PartDetail[] = [
	{ lod: 0, hasJoints: true, maxSides: 16 },
	{ lod: 0, hasJoints: false, maxSides: 16 },
	{ lod: 0, hasJoints: false, maxSides: 6 },
	{ lod: 1, hasJoints: false, maxSides: 8 },
	{ lod: 1, hasJoints: false, maxSides: 4 },
	{ lod: 2, hasJoints: false, maxSides: 6 },
	{ lod: 2, hasJoints: false, maxSides: 3 }
];
const GONE = LEVELS.length;
/** First level without joints. */
const PLAIN = 1;
/** Level at which the skin turns into distant walls, its coarsest form. */
const DISTANT = 5;
const FIRST_LEVEL: Readonly<Record<FacadeLod, number>> = { 0: 0, 1: 3, 2: 5 };

type ShedStep = readonly [level: number, ...kinds: PartKind[]];

const MINOR: PartKind[] = ['minorBrace', 'stay', 'deck', 'minorBeam', 'truss'];
const ROUND: PartKind[] = ['trunk', 'branch', 'column', 'cowl', 'intake', 'crown', 'beam', 'brace'];
const BODIES: PartKind[] = ['pod', 'transit', 'room', 'rigging', 'parapet'];

/** Order of shedding: joints, pipe sides, minor steel, skin relief, bundles, distant cells. */
const SHED_ORDER: readonly ShedStep[] = [
	[PLAIN, ...MINOR, ...ROUND, ...BODIES, 'skin'],
	[2, ...ROUND, 'transit', 'rigging'],
	[3, ...MINOR],
	[3, 'skin'],
	[3, ...ROUND, ...BODIES],
	[4, ...MINOR, ...ROUND, ...BODIES],
	[5, 'minorBrace', 'minorBeam', 'stay', 'truss', 'deck'],
	[GONE, 'stay', 'deck'],
	[GONE, 'minorBrace'],
	[5, 'cowl', 'intake', 'branch', 'pod', 'rigging'],
	[DISTANT, 'skin'],
	[5, ...ROUND, ...BODIES],
	[6, ...MINOR, ...ROUND, 'transit'],
	[GONE, 'minorBeam', 'intake'],
	[GONE, 'truss', 'branch'],
	[GONE, 'rigging', 'parapet'],
	[GONE, 'pod'],
	[GONE, 'cowl'],
	[GONE, 'beam'],
	[GONE, 'trunk'],
	[GONE, 'brace', 'crown'],
	[GONE, 'transit', 'column', 'room']
];

/**
 * Chooses a level for every part so that the measured total stays within the budget of the LOD.
 *
 * @param compose - Lists all parts; `isCoarse` merges the skin of every wall and thins lofts.
 * @throws RangeError when the closed walls and caps alone exceed the budget.
 */
export function governParts(
	compose: (isCoarse: boolean) => readonly TubePart[],
	lod: FacadeLod
): GovernedPart[] {
	const detailed = compose(false);
	const parts = enclosureCost(detailed) > BUDGETS[lod] ? compose(true) : detailed;
	const first = FIRST_LEVEL[lod];
	const levels = parts.map(({ hasJoints }) => (first === 0 && !hasJoints ? PLAIN : first));
	const costs = parts.map((part, i) => measure(part, levels[i]));
	let total = costs.reduce((sum, cost) => sum + cost, 0);
	for (const [level, i] of shedSteps(parts)) {
		if (total <= BUDGETS[lod]) break;
		if (levels[i] >= level) continue;
		const cost = measure(parts[i], level);
		total += cost - costs[i];
		[levels[i], costs[i]] = [level, cost];
	}
	if (total > BUDGETS[lod]) {
		throw new RangeError(
			`Tube volume needs ${total} triangles at LOD ${lod}; expected at most ${BUDGETS[lod]}`
		);
	}
	return parts.flatMap((part, i) => {
		return levels[i] === GONE ? [] : [{ part, detail: LEVELS[levels[i]] }];
	});
}

/** Fewest triangles of the parts that close the building and therefore never drop. */
function enclosureCost(parts: readonly TubePart[]): number {
	return parts
		.filter(({ kind }) => kind === 'shell' || kind === 'skin')
		.reduce((sum, part) => sum + measure(part, DISTANT), 0);
}

/** Levels and part indices in the order of shedding, highest rank first within a step. */
function shedSteps(parts: readonly TubePart[]): (readonly [level: number, part: number])[] {
	const order = parts.map((_, i) => i).sort((a, b) => parts[b].rank - parts[a].rank || a - b);
	return SHED_ORDER.flatMap(([level, ...kinds]) =>
		order.filter((i) => kinds.includes(parts[i].kind)).map((i) => [level, i] as const)
	);
}

/** Counts the triangles of a part without building them. */
function measure(part: TubePart, level: number): number {
	if (level === GONE) return 0;
	const counter = new TriangleCounter();
	part.draw({ opaque: counter, glass: counter, detail: LEVELS[level] });
	return counter.triangles;
}

/** Sink that only counts. */
class TriangleCounter implements TubeSink {
	triangles = 0;

	/** Adds one or two triangles. */
	polygon(_wall: TubeWall, _paint: TubePaint, corners: readonly Corner[]): void {
		this.triangles += corners.length - 2;
	}
}
