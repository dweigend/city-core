/** Finds every house that a Flora node greens and where each one stands in the world. */

import { Buildings } from '../../buildings/buildings.ts';
import type { CityNode } from '../../city-node.ts';
import { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { EnvelopeSet } from '../../envelope/envelope-set.ts';
import type { Vec3 } from '../../ports.ts';
import { sceneNodes, sceneOf } from '../../scene-query.ts';

/** One house: a local Envelope, the params it is built with, and its world pose `T · Ry · S`. */
export interface PlacedBuilding {
	/** Authored or derived key, empty for an unnamed Envelope. */
	readonly name: string;
	readonly envelope: Envelope;
	readonly params: EnvelopeAttributes;
	/** World translation in meters. */
	readonly position: Vec3;
	/** Rotation about +Y in radians. */
	readonly rotationY: number;
	/** Local scale per axis. */
	readonly scale: Vec3;
	/** True when this house receives plants; false keeps it as an obstacle and shade caster only. */
	readonly planted: boolean;
}

/** Most houses per EnvelopeSet or Buildings node that get plants, so large cities stay fast. */
const MAX_NODE_BUILDINGS = 64;
const UNSCALED: Vec3 = Object.freeze([1, 1, 1] as const);

/** Houses of the whole scene around `node` in scene order; of its topmost parent without a scene. */
export function placedBuildings(node: CityNode): PlacedBuilding[] {
	return [...sceneNodes(sceneOf(node))].flatMap((owner) => {
		if (owner instanceof EnvelopeSet) return setBuildings(owner);
		if (owner instanceof Buildings)
			return owner.envelopes.map((envelope, i) =>
				standaloneBuilding(envelope, i < MAX_NODE_BUILDINGS)
			);
		return owner instanceof Envelope ? [standaloneBuilding(owner, true)] : [];
	});
}

/** Values that change whenever the pose does, for the caches of a plan. */
export function poseKeys({ position, rotationY, scale }: PlacedBuilding): readonly number[] {
	return [...position, rotationY, ...scale];
}

function standaloneBuilding(envelope: Envelope, planted: boolean): PlacedBuilding {
	const { name, params, worldPosition: position, rotationY } = envelope;
	return { name, envelope, params, position, rotationY, scale: UNSCALED, planted };
}

/** All placements with a prototype, keyed by their place in the authored list (A6). */
function setBuildings(set: EnvelopeSet): PlacedBuilding[] {
	const prototypes = new Map(
		set.prototypes.map((envelope) => [
			envelope.name,
			{ envelope, params: set.resolvedParams(envelope) }
		])
	);
	let plantedCount = 0;
	return set.placements.flatMap((placement, i): PlacedBuilding[] => {
		const { prototype, position, rotationY = 0, scale = UNSCALED } = placement;
		const source = prototypes.get(prototype);
		if (!source) return [];
		const planted = plantedCount < MAX_NODE_BUILDINGS;
		plantedCount++;
		const name = `${set.name || 'set'}/${i}/${prototype}`;
		return [{ name, ...source, position, rotationY, scale, planted }];
	});
}
