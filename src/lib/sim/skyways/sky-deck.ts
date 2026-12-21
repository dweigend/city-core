/**
 * Fits strictly convex, SAT-verified rounded organic sky-deck Pads beside tower facades
 * for the 'tags' pattern using roundPolygon2D and the shared ClearanceWorld.
 */

import type { Port, Vec2, Vec3 } from '../ports.ts';
import { facingCos, rightXZ, unitXZ } from './chord.ts';
import { checkPolygonClear } from './clearance.ts';
import type { ClearanceWorld, SkywayWorldIndex } from './clearance-world.ts';
import { compareKeys } from './key-order.ts';
import { roundPolygon2D } from './patch.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type { SkywayPad } from './skyway-plan.ts';

/** Scored same-landmass candidate port pair for the 'tags' pattern. */
export interface TagCandidate {
	readonly a: Port;
	readonly b: Port;
	readonly pairKey: string;
	readonly span: number;
	readonly score: number;
}

/** Fitted rounded sky-deck Pad plus bridge exit point and direction on its front rim. */
export interface FittedSkyDeck {
	readonly pad: SkywayPad;
	readonly exitPoint: Vec3;
	readonly exitDirXZ: Vec2;
}

/** Pair of fitted sky-deck Pads for both ends of a tall tower-to-tower sky-deck bridge. */
export interface FittedSkyDeckPair {
	readonly deckA: FittedSkyDeck;
	readonly deckB: FittedSkyDeck;
}

const lobeSizes = [
	{ depth: 4.4, backHalf: 3.8 },
	{ depth: 3.6, backHalf: 3.2 },
	{ depth: 2.9, backHalf: 2.6 }
] as const;

const deckLimits = {
	minFloors: 8,
	minLevel: 6,
	minSpan: 14,
	facadeOffset: 0.06,
	exitInset: 0.25,
	candLevel: 4,
	minFacing: 0.45
} as const;

/** Collects and scores same-landmass building port pairs matching inputs.tagRule. */
export function collectTagCandidates(
	world: SkywayWorldIndex,
	inputs: SkywaysInputs
): TagCandidate[] {
	const ports = [...world.portByKey.values()].filter(
		(p) =>
			(p.kind === 'door' || p.kind === 'deck' || p.kind === 'roof') &&
			p.level >= deckLimits.candLevel
	);
	const out: TagCandidate[] = [];
	ports.forEach((a, i) => {
		for (let j = i + 1; j < ports.length; j++) {
			const candidate = scorePair(a, ports[j], inputs);
			if (candidate) out.push(candidate);
		}
	});
	return out.sort((u, v) => u.score - v.score || compareKeys(u.pairKey, v.pairKey));
}

/** Runs for every port pair, so the cheap distance checks come before tags and facing. */
function scorePair(a: Port, b: Port, inputs: SkywaysInputs): TagCandidate | undefined {
	const dy = Math.abs(b.point[1] - a.point[1]);
	if (dy > inputs.maxOutdoorRise || Math.abs(b.point[0] - a.point[0]) > inputs.maxSpan)
		return undefined;
	const span = Math.hypot(b.point[0] - a.point[0], b.point[2] - a.point[2]);
	if (span < inputs.minSpan || span > inputs.maxSpan) return undefined;
	if (a.unit === b.unit || a.landmass !== b.landmass) return undefined;
	const { from, to } = inputs.tagRule;
	const matches = (hasTag(a, from) && hasTag(b, to)) || (hasTag(a, to) && hasTag(b, from));
	if (!matches) return undefined;
	const align = Math.min(
		facingCos(a.point, a.normal, b.point),
		facingCos(b.point, b.normal, a.point)
	);
	if (align < deckLimits.minFacing) return undefined;
	const pairKey = a.unit < b.unit ? `${a.unit}|${b.unit}` : `${b.unit}|${a.unit}`;
	return { a, b, pairKey, span, score: span - align * 12 + dy * 4 - (a.level + b.level) * 0.35 };
}

function hasTag({ tags }: Port, wanted: string): boolean {
	return wanted === '*' || wanted === 'any' || (tags?.includes(wanted) ?? false);
}

/** Attempts to fit matched sky-deck Pads at both ends of an eligible tall-tower link. */
export function tryFitSkyDeckPair(
	world: SkywayWorldIndex,
	a: Port,
	b: Port,
	span: number,
	inputs: SkywaysInputs,
	key: string,
	child: string
): FittedSkyDeckPair | undefined {
	if (!inputs.tagRule.skyDeck || span < deckLimits.minSpan) return undefined;
	if (Math.abs(a.point[1] - b.point[1]) > 0.1 || Math.min(a.level, b.level) < deckLimits.minLevel)
		return undefined;
	const unitA = world.unitByKey.get(a.unit);
	const unitB = world.unitByKey.get(b.unit);
	if (!unitA || !unitB || Math.min(unitA.floors, unitB.floors) < deckLimits.minFloors)
		return undefined;
	const half = inputs.width * 0.5;
	const { thickness, headroom } = inputs;
	const deckA = fitSkyDeckPad(
		world.clearance,
		a,
		b,
		half,
		thickness,
		headroom,
		`${key}:pad-a`,
		child
	);
	const deckB = fitSkyDeckPad(
		world.clearance,
		b,
		a,
		half,
		thickness,
		headroom,
		`${key}:pad-b`,
		child
	);
	return deckA && deckB ? { deckA, deckB } : undefined;
}

/** Attempts to fit the largest SAT-clear rounded sky-deck Pad outside a tower facade port. */
export function fitSkyDeckPad(
	world: ClearanceWorld,
	port: Port,
	partner: Port,
	bridgeHalf: number,
	thickness: number,
	headroom: number,
	key: string,
	child: string
): FittedSkyDeck | undefined {
	const out = unitXZ(port.normal[0], port.normal[2]);
	const tan = rightXZ(out[0], out[1]);
	const toPartner = unitXZ(partner.point[0] - port.point[0], partner.point[2] - port.point[2]);
	const skew = Math.max(-0.45, Math.min(0.45, toPartner[0] * tan[0] + toPartner[1] * tan[1]));
	const y = port.point[1];
	for (const { depth, backHalf } of lobeSizes) {
		const outer = roundPolygon2D(
			buildLobeRing(port.point, out, tan, depth, backHalf, bridgeHalf, skew),
			Math.min(1.9, depth * 0.44, backHalf * 0.42),
			4
		);
		if (checkPolygonClear(world, outer, y - thickness, y + headroom, { thickness, headroom }))
			continue;
		const shift = skew * depth * 0.38;
		const dist = deckLimits.facadeOffset + depth - deckLimits.exitInset;
		const exitPoint: Vec3 = [
			port.point[0] + tan[0] * shift + out[0] * dist,
			y,
			port.point[2] + tan[1] * shift + out[1] * dist
		];
		const exitDirXZ = unitXZ(
			out[0] * 0.65 + toPartner[0] * 0.35,
			out[1] * 0.65 + toPartner[1] * 0.35
		);
		return {
			pad: Object.freeze({
				key,
				child,
				outer: Object.freeze(outer),
				holes: Object.freeze([]),
				y,
				thickness
			}),
			exitPoint,
			exitDirXZ
		};
	}
	return undefined;
}

function buildLobeRing(
	origin: Vec3,
	out: Vec2,
	tan: Vec2,
	depth: number,
	backHalf: number,
	bridgeHalf: number,
	skew: number
): Vec2[] {
	const shift = skew * depth * 0.38;
	const midHalf = backHalf * 1.1;
	const frontHalf = Math.min(backHalf * 0.72, Math.max(bridgeHalf + 0.45, backHalf * 0.6));
	const [v0, vMid, vFront] = [
		deckLimits.facadeOffset,
		deckLimits.facadeOffset + depth * 0.54,
		deckLimits.facadeOffset + depth
	];
	const pt = (u: number, v: number): Vec2 => [
		origin[0] + tan[0] * u + out[0] * v,
		origin[2] + tan[1] * u + out[1] * v
	];
	return [
		pt(-backHalf, v0),
		pt(backHalf, v0),
		pt(midHalf + shift * 0.45, vMid),
		pt(frontHalf + shift, vFront),
		pt(-frontHalf + shift, vFront),
		pt(-midHalf + shift * 0.45, vMid)
	];
}
